import Foundation
import WebKit
import BPHost
import BPLogic

/// A file comes down by `WKDownload` from a web view that shares the login's store, to `Caches/incoming/<uuid>/` and nowhere else (impl-spec, Files). Nothing of the address is kept or shown; a page in the file's place, a refusal or a redirect off Bandcamp's hosts ends it.
@MainActor final class FileFetcher: NSObject, WKDownloadDelegate {
    nonisolated struct Fetched: Sendable { var file: URL; var name: String; var bytes: Int64 }
    /// `notTheFile`: a page, or an answer that is not a success. `network`: it did not come, after the system's resume. `cancelled`: stopped by whoever asked.
    enum Failure: Error { case notTheFile, network, cancelled }

    private final class Job {
        var cont: CheckedContinuation<Fetched, Error>?
        var dir: URL?, name = "", why: Failure?, tries = 0, cancelled = false
        var download: WKDownload?, watch: NSKeyValueObservation?
        let progress: @MainActor (Double) -> Void
        init(progress: @escaping @MainActor (Double) -> Void) { self.progress = progress }
    }

    private lazy var web = WKWebView(frame: .zero, configuration: Engine.configuration(.parked))
    private var jobs: [ObjectIdentifier: Job] = [:]
    /// The system resumes a dropped file from where it was this many times before it counts as lost.
    private static let resumes = 3
    private static let hosts = ["bandcamp.com", "bcbits.com"]

    static var incoming: URL { FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0].appending(path: "incoming", directoryHint: .isDirectory) }

    /// Empties `incoming`: at each start, and what was half done is gone (AC-35).
    static func clearIncoming() { try? FileManager.default.removeItem(at: incoming); try? FileManager.default.createDirectory(at: incoming, withIntermediateDirectories: true) }

    /// Removes the folder a fetched file was in, once it is placed or has failed.
    static func discard(_ f: Fetched) { try? FileManager.default.removeItem(at: f.file.deletingLastPathComponent()) }

    /// Only a file's own address: https on Bandcamp's hosts. `progress` is 0 to 1, as the file comes. Cancelling the task stops the file.
    func fetch(_ address: Signed, progress: @escaping @MainActor (Double) -> Void) async throws -> Fetched {
        let url = address.url
        guard DownloadPage.trusted(url, Self.hosts) else { throw Failure.notTheFile }
        let job = Job(progress: progress)
        return try await withTaskCancellationHandler {
            try await withCheckedThrowingContinuation { (cont: CheckedContinuation<Fetched, Error>) in
                job.cont = cont
                if Task.isCancelled { job.cancelled = true; finish(job, .failure(Failure.cancelled)); return }
                Task { @MainActor in
                    guard !job.cancelled else { return finish(job, .failure(Failure.cancelled)) }
                    // In the handler itself, never after an `await`: WebKit cancels (-999) a file whose answer comes before its delegate (2026-12-17).
                    web.startDownload(using: URLRequest(url: url)) { [self] d in if job.cancelled { d.cancel() } else { attach(job, d) } } // a stop that came while it was starting
                }
            }
        } onCancel: { Task { @MainActor in job.cancelled = true; _ = await job.download?.cancel(); self.finish(job, .failure(Failure.cancelled)) } }
    }

    private func attach(_ job: Job, _ d: WKDownload) {
        d.delegate = self
        job.download = d
        job.watch = d.progress.observe(\.fractionCompleted, options: [.new]) { [weak job] p, _ in let f = p.fractionCompleted; Task { @MainActor in job?.progress(f) } }
        jobs[ObjectIdentifier(d)] = job
    }

    private func finish(_ job: Job, _ result: Result<Fetched, Error>) {
        guard let cont = job.cont else { return }
        job.cont = nil; job.watch = nil
        if let d = job.download { jobs[ObjectIdentifier(d)] = nil }
        if case .failure = result, let dir = job.dir { try? FileManager.default.removeItem(at: dir) }
        cont.resume(with: result)
    }

    // MARK: WKDownloadDelegate

    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String, completionHandler: @escaping @MainActor @Sendable (URL?) -> Void) {
        guard let job = jobs[ObjectIdentifier(download)] else { return completionHandler(nil) }
        let http = response as? HTTPURLResponse
        if (http.map { !(200...299).contains($0.statusCode) } ?? false) || (response.mimeType ?? "").hasPrefix("text/") { job.why = .notTheFile; return completionHandler(nil) }
        let dir = job.dir ?? Self.incoming.appending(path: UUID().uuidString, directoryHint: .isDirectory)
        do { try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true) } catch { job.why = .network; return completionHandler(nil) }
        job.dir = dir; job.name = suggestedFilename
        completionHandler(dir.appending(path: Unpack.cleanFile(suggestedFilename)))
    }

    /// A redirect off Bandcamp's hosts, or off https, is refused.
    func download(_ download: WKDownload, willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest, decisionHandler: @escaping @MainActor @Sendable (WKDownload.RedirectPolicy) -> Void) {
        decisionHandler(request.url.map { DownloadPage.trusted($0, Self.hosts) } == true ? .allow : .cancel)
    }

    func downloadDidFinish(_ download: WKDownload) {
        guard let job = jobs[ObjectIdentifier(download)] else { return }
        guard let dir = job.dir, let file = (try? FileManager.default.contentsOfDirectory(at: dir, includingPropertiesForKeys: nil))?.first,
              let bytes = ((try? FileManager.default.attributesOfItem(atPath: file.path))?[.size] as? NSNumber)?.int64Value else { return finish(job, .failure(Failure.notTheFile)) }
        finish(job, .success(Fetched(file: file, name: job.name, bytes: bytes)))
    }

    /// A dropped connection or a sleep goes on where it was, from WebKit's resume data, a few times; anything else ends the line.
    func download(_ download: WKDownload, didFailWithError error: any Error, resumeData: Data?) {
        guard let job = jobs[ObjectIdentifier(download)] else { return }
        jobs[ObjectIdentifier(download)] = nil
        #if DEBUG
        let e = error as NSError; FileHandle.standardError.write(Data("drive: file failed \(e.domain) \(e.code) resume \(resumeData != nil) why \(String(describing: job.why))\n".utf8)) // no address: a code
        #endif
        if job.cancelled { return finish(job, .failure(Failure.cancelled)) }
        guard job.why == nil, let data = resumeData, job.tries < Self.resumes else { return finish(job, .failure(job.why ?? Failure.network)) }
        job.tries += 1
        Task { @MainActor in
            try? await Task.sleep(for: .seconds(2 * job.tries))
            guard !job.cancelled else { return finish(job, .failure(Failure.cancelled)) }
            web.resumeDownload(fromResumeData: data) { [self] d in if job.cancelled { d.cancel(); finish(job, .failure(Failure.cancelled)) } else { attach(job, d) } }
        }
    }
}
