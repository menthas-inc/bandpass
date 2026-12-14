package dev.bandpass.bandcamp

/** Why a Bandcamp call failed. Never carries a URL, a body or a header (BP-6). */
sealed interface Failure {
    data object Network : Failure
    data class Http(val status: Int, val reason: String? = null) : Failure
    /** The answer no longer has the shape Bandpass knows: "Bandcamp changed something". */
    data object Shape : Failure
    data object RateLimited : Failure
    /** An HTML answer where JSON was expected: Bandcamp's challenge page. */
    data object Challenge : Failure
    data object LoggedOut : Failure
    /** This run's own call budget is used up; the next run carries on (impl-spec, the per-run cap). */
    data object Spent : Failure
    /** Nothing is called until [until] (a 429, or a cap reached). */
    data class Paused(val until: Long, val why: Pause = Pause.Limit) : Failure
}

/** Who set a pause: Bandcamp's 429, Bandpass's own hourly or daily cap, or Bandcamp not answering (the back-off). */
enum class Pause { Limit, Own, Unanswered }

sealed interface Got<out T> {
    data class Ok<T>(val value: T) : Got<T>
    data class Fail(val failure: Failure) : Got<Nothing>
}
