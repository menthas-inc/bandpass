# Compute platform for nightly prediction and weekly training (read 2026-11-24)

All prices were read on 2026-11-24 from the linked page unless a line says otherwise. "API" means a vendor's own price feed or catalog endpoint, read live that day. Third-party trackers are labelled; trackers, isdown, Northflank, Enterprise DNA, aisotools and the Hugging Face forum threads were read only as search-result summaries, not opened, so treat them as leads. Months are 30.44 nights and 4.348 weeks.

## Which platform, ranked (the answer)

### Takeaway
Use **Modal** for the GPU work and any CPU job that wants its own size. The whole spec'd workload is about $37 to $46 a month at list, $7 to $16 after the $30 monthly credit. **Hugging Face Jobs** is the cheapest by far ($8 to $16 list, no credit) and the most portable (plain `docker run` semantics), but its low CPU price stops at 32 GB RAM and 50 GB disk. **Cloud Run jobs + Cloud Scheduler** is the conservative third ($32 to $57 after the free tier), capped at 32 GiB. The zero-migration baseline is to leave CPU jobs on Railway (already about $9.50 a month) and put only GPU jobs on Modal, where they fit inside the free credit.

### Cited Findings
- Modal: $0 Starter plan, $30/month credit, per-second CPU, RAM and GPU (T4 to B300), crons built in — [Modal pricing](https://modal.com/pricing)
- HF Jobs: any account with a positive credit balance, 8 vCPU/32 GB at $0.03/h, T4 $0.40, L4 $0.80, A10G $1.00, A100 80 GB $2.50 per hour, per-minute billing, cron, retries, mounted buckets — [Jobs pricing](https://huggingface.co/docs/hub/jobs-pricing), [schedule](https://huggingface.co/docs/hub/jobs-schedule), [configuration](https://huggingface.co/docs/hub/jobs-configuration)
- Cloud Run jobs: $0.000018/vCPU-s, $0.000002/GiB-s, L4 $0.0001867/s, 7-day CPU timeout, 12 h GPU timeout (preview) — [Cloud Run pricing](https://cloud.google.com/run/pricing), [task timeout](https://docs.cloud.google.com/run/docs/configuring/task-timeout)
- Railway: no GPU found in the plans page or in the whole published changelog (both were text-searched for "gpu" with zero hits), only user requests — [plans](https://docs.railway.com/reference/pricing/plans), [changelog](https://railway.com/llms-changelog.md), [GPU request thread](https://station.railway.com/community/gpu-support-vllm-b92b5375)

### Inferences
1. **Modal first.** It is the only candidate with all of: per-job CPU/RAM/GPU from one Python file, T4/L4/A10/L40S/A100, cron with time zones, 24 h timeouts, a JS SDK that a Node server can call, shared volumes with 1 TiB free, $0 base fee. Costs to accept: preemption (CPU too), 1-day logs, 5 crons, SDK lock-in. Design for it: make each stage (build, predict, cluster, index) its own function writing one finished artifact, so a preemption reruns 10 to 44 minutes rather than 110, and keep the job bodies as plain `python -m job` modules in a normal image so the Modal file is a thin wrapper.
2. **HF Jobs second (first if price and portability win).** It reads best as "cheap docker runner". Risk: $0.03/h for 8 vCPU/32 GB is about 15 times below Modal's list ($0.444/h) and 12 times below EC2 m7i.2xlarge ($0.403/h), so treat the vCPUs as possibly shared or slower and time one build there before planning on it. The next CPU size is 124 GB at $1.00/h, so growth past 32 GB moves the nightly CPU cost from about $1.70 to about $56 a month.
3. **Cloud Run third.** Standard OCI image, IAM, unlimited cron for cents, the API most likely to exist unchanged in five years. Costs: GCP set-up, 32 GiB ceiling, files written to the default filesystem count as memory, one GPU type that suits (L4).
4. **Baseline to beat: Railway CPU + Modal GPU.** Railway bills actual use, which suits a job averaging 1.4 vCPU. Modal GPU use (weekly 2 h + nightly 10 min on L4, about $14) fits in the $30 credit, so the marginal cost is $0. This is the smallest change that adds a GPU and separates training from prediction. It stops working when a CPU stage needs more than 24 GB in one process, and it needs the dataset moved off the Railway volume (a volume attaches to one service).
5. The credit makes "everything on Modal" and "only GPU on Modal" nearly equal in cost. The choice is about ops, not money.
6. Not shortlisted and why: RunPod (good prices, but no scheduler, repeated 2026 price rises, Low stock on every modest GPU today); Beam (GPU-attached CPU at $0.19/vCPU-h, $20 minimum plan); AWS Batch/SageMaker/Fargate (no GPU on Fargate, most set-up); Azure Container Apps (T4/A100 serverless but dearest CPU); Lambda (A10 is 30 vCPU/226 GiB, manual termination, no CPU instances, no scheduler); Vast.ai (cheapest GPUs, variable hosts, no scheduler); Hetzner (no cloud GPU, 2026 price rises); Lightning (dear L40S, free plan sessions); Fly (GPUs gone).

### Gaps
- Nobody's CPU was benchmarked on this workload. HF `cpu-upgrade` throughput is the single most valuable thing to measure (one nightly build, under $0.10).

## Per-platform facts: GPUs, CPU/RAM price, limits, timeouts, cron, billing

### Takeaway
Only Modal, HF Jobs, Beam, Cloud Run, Azure Container Apps and Lightning are "run this container on that size, then nothing" with a modest GPU. RunPod, Vast and Lambda rent machines or endpoints and need an outside scheduler. Railway, Fly and Fargate are CPU only.

### Cited Findings

**Modal**
- Per second: T4 $0.000164, L4 $0.000222, A10 $0.000306, L40S $0.000542, A100 40 GB $0.000583, A100 80 GB $0.000694, RTX PRO 6000 $0.000842, H100 $0.001097 (per hour: 0.590, 0.799, 1.102, 1.951, 2.099, 2.498, 3.031, 3.949) — [pricing](https://modal.com/pricing)
- CPU $0.0000131 per physical core-second (1 core = 2 vCPU, so $0.0236 per vCPU-hour), RAM $0.00000222/GiB-s ($0.0080/GiB-h); volumes $0.09/GiB-month after 1 TiB free; egress $0.04/GiB after 1 TiB free on Starter — [pricing](https://modal.com/pricing)
- Billed on the higher of request and actual use; containers may burst above the request if the worker has room (default CPU limit is request + 16 cores); ephemeral disk quota 512 GiB, up to 3 TiB — [resources](https://modal.com/docs/guide/resources)
- Starter: 100 containers, 10 GPUs, 5 deployed crons, 1-day log retention, unlimited secrets and custom images. Team is $250/month (30-day logs, unlimited crons) — [pricing](https://modal.com/pricing)
- A web app warm-up cost: containers stay alive 60 s after the last input by default and that is billed (configurable) — [pricing FAQ](https://modal.com/pricing)
- Timeout 1 s to 24 h, default 300 s — [timeouts](https://modal.com/docs/guide/timeouts)
- Cron: `modal.Cron("0 6 * * *", timezone=...)`; schedules cannot be paused, only removed and redeployed; "run now" in the dashboard — [cron](https://modal.com/docs/guide/cron.md)
- All functions, CPU included, are preemptible; a preempted input restarts. `nonpreemptible=True` is CPU-only and costs 3x — [preemption](https://modal.com/docs/guide/preemption)
- Region is free to float; pinning costs 1.15x (broad, `us`) or 1.75x (narrow) — [region selection](https://modal.com/docs/guide/region-selection.md)
- GPU use requires a payment method on file — [gpu](https://modal.com/docs/guide/gpu.md)
- Volumes: explicit commit/reload (background commit every few seconds and at exit), last write wins, no distributed file locking, up to 2.5 GB/s unguaranteed; v2 recommended, v1 still the default — [volumes](https://modal.com/docs/guide/volumes)
- Can mount S3, R2 and GCS buckets in place — [cloud bucket mounts](https://modal.com/docs/guide/cloud-bucket-mounts.md)
- Retries: `retries=N` or `modal.Retries`; crashed containers of a deployed app are retried indefinitely with back-off — [retries](https://modal.com/docs/guide/retries)
- 2026 changes: sandbox tier priced at 3x list added mid-year, region surcharge floor cut from 1.5x to 1.15x in September, base rates unchanged (third-party tracker) — [pricingsaas](https://pricingsaas.com/news/article/modal-slashes-region-surcharge-floor-from-1-5x-to-1-15x-across-all-tiers)

**Hugging Face Jobs**
- CPU: 2 vCPU/16 GB/50 GB disk $0.01/h; 8 vCPU/32 GB/50 GB $0.03/h; 16 vCPU/124 GB/1000 GB $1.00/h; 32 vCPU/256 GB $1.90/h. GPU: T4 small (4 vCPU/15 GB) $0.40; T4 medium (8/30) $0.60; L4 (8/30, 400 GB disk) $0.80; A10G small (4/15) $1.00; A10G large (12/46) $1.50; L40S (8/62) $1.80; A100 80 GB (12/142) $2.50 — [Jobs pricing](https://huggingface.co/docs/hub/jobs-pricing); confirmed by the [live hardware API](https://huggingface.co/api/jobs/hardware) ($0.0005/min for cpu-upgrade)
- Billed per minute while Starting or Running, not while building; needs a positive credit balance, no subscription required — [Jobs pricing](https://huggingface.co/docs/hub/jobs-pricing)
- Default timeout 30 minutes, set with `--timeout` in s/m/h/d; `--attempts N` retries under the same job ID; secrets encrypted server-side; `--env`, labels, SSH into a job (not scheduled ones) — [configuration](https://huggingface.co/docs/hub/jobs-configuration)
- Cron syntax or aliases; suspend, resume, reschedule, trigger now — [schedule](https://huggingface.co/docs/hub/jobs-schedule)
- Any Docker image or a `uv` script — [overview](https://huggingface.co/docs/hub/jobs-overview)
- Storage buckets mount read-write into a job and cache on its disk; `hf sync` from anywhere; S3-compatible API — [buckets](https://huggingface.co/docs/hub/storage-buckets). 100 GB private storage free, PRO ($9/month) 1 TB — [storage limits](https://huggingface.co/docs/hub/storage-limits), [pricing](https://huggingface.co/pricing). Above that $18/TB-month private with egress and CDN included — [storage](https://huggingface.co/storage)
- HF's own advice: for Parquet scans read `hf://` directly (several times faster than through a mount); mounts suit whole-file reads — [large datasets](https://huggingface.co/docs/hub/jobs-large-datasets)
- Logs are kept after the job and readable any time; `hf jobs stats` gives live CPU/RAM/GPU — [manage](https://huggingface.co/docs/hub/jobs-manage)

**Google Cloud Run jobs + Cloud Scheduler**
- $0.000018/vCPU-s ($0.0648/h), $0.000002/GiB-s ($0.0072/h), free 240,000 vCPU-s and 450,000 GiB-s a month, 1-minute minimum then 100 ms; L4 without zonal redundancy $0.0001867/s ($0.672/h), RTX PRO 6000 $0.00036522/s ($1.315/h) — [pricing](https://cloud.google.com/run/pricing)
- New in 2026: **delayed jobs** (Preview): start within 12 h, total run capped at 12 h, 30% cheaper CPU and RAM ($0.0000126 and $0.0000014; prices may change every 30 days) — [pricing](https://cloud.google.com/run/pricing), [delayed jobs](https://docs.cloud.google.com/run/docs/delayed-jobs)
- 8 vCPU / 32 GiB maximum per container; default filesystem writes use memory — [memory limits](https://docs.cloud.google.com/run/docs/configuring/jobs/memory-limits). A separate ephemeral-disk line is priced at $0.000109589/GiB-h — [pricing](https://cloud.google.com/run/pricing)
- GPU jobs: L4 (min 4 vCPU, 16 GiB; us-central1, us-east4) or RTX PRO 6000 (min 20 vCPU, 80 GiB); first 3 GPUs of quota granted automatically; failover is best effort — [GPU jobs](https://docs.cloud.google.com/run/docs/configuring/jobs/gpu)
- Timeout 168 h CPU, 12 h GPU (preview); CPU tasks are live migrated, GPU tasks are terminated with 10 s notice at maintenance — [task timeout](https://docs.cloud.google.com/run/docs/configuring/task-timeout)
- Cloud Scheduler: 3 jobs free per billing account, then $0.10 per job per 31 days — [Scheduler pricing](https://cloud.google.com/scheduler/pricing)
- Compute Engine for Batch or Vertex-style VMs: g2-standard-4 (L4, 4 vCPU, 16 GiB) $0.7068/h on demand, g2-standard-8 $0.8536/h — [accelerator pricing](https://cloud.google.com/products/compute/pricing/accelerator-optimized)

**RunPod**
- Page dated 2026-11-12. Pods, Secure Cloud per hour: A5000 $0.27, L4 $0.69, A40 $0.59, 3090 $0.50, 4090 $0.89, L40S $1.09, A100 PCIe $2.09. Serverless per hour: 16 GB tier $0.58, L4/A5000/3090 $0.75, 4090 $1.34, A40 $1.22, L40S $1.89, A100 $2.99 — [pricing](https://www.runpod.io/pricing)
- Community Cloud API prices: A5000 $0.16, L4 $0.44, A40 $0.35, 4090 $0.34, L40S $0.79, A100 PCIe $1.19. Every one of L4, A5000, A40, 4090, L40S, A100 showed stock "Low"; 3090, A4000, A4500 and L40 returned no stock — [RunPod GraphQL API](https://api.runpod.io/graphql) (queried live)
- CPU pods (not on the pricing page; from the same live API, US-KS-2): 4 vCPU/32 GB $0.22/h, 8 vCPU/32 GB $0.32/h, 4 vCPU/16 GB $0.16/h, stock High. CPU serverless 8/32 $0.40/h — [RunPod GraphQL API](https://api.runpod.io/graphql)
- Serverless: billed per second from worker start including cold start and idle timeout; execution timeout 5 s to 7 days (default 10 min); job TTL default 24 h includes queue time — [serverless pricing](https://docs.runpod.io/serverless/pricing), [endpoint settings](https://docs.runpod.io/serverless/endpoints/endpoint-configurations)
- Network volume $0.07/GB-month; a volume ties the endpoint to one data centre — [pricing](https://www.runpod.io/pricing), [endpoint settings](https://docs.runpod.io/serverless/endpoints/endpoint-configurations)
- No cron product in the docs index (text-searched for schedule/cron; only batch inference jobs and Slurm on clusters) — [docs index](https://docs.runpod.io/llms.txt)

**Railway**
- $0.000463/vCPU-min ($0.0278/h), $0.000231/GB-min ($0.0139/h), volume $0.15/GB-month, egress $0.05/GB; Pro $20/month including $20 of usage — [plans](https://docs.railway.com/reference/pricing/plans)
- Pro: 24 vCPU and 24 GB per replica; more only by adding replicas — [scaling](https://docs.railway.com/deployments/scaling)
- Cron services: 5-minute minimum, UTC, start can vary by minutes, a run is skipped if the previous one is still active — [cron jobs](https://docs.railway.com/reference/cron-jobs)
- One volume per service and a service with a volume cannot have replicas; volumes 3,000 IOPS each way — [volumes](https://docs.railway.com/volumes/reference)
- Buckets: $0.015/GB-month, S3 operations and egress free, but uploads from a service to a bucket count as service egress ($0.05/GB) — [bucket billing](https://docs.railway.com/storage-buckets/billing)
- API limits 10,000 requests/hour on Pro — [public API](https://docs.railway.com/reference/public-api)

**AWS**
- Fargate us-east-1: $0.04048/vCPU-h, $0.004445/GB-h, storage $0.000111/GB-h, no GPU; ARM is cheaper — [Fargate pricing](https://aws.amazon.com/fargate/pricing/), figures from its [price feed](https://b0.p.awsstatic.com/pricing/2.0/meteredUnitMaps/ecs/USD/current/ecs.json) published 2026-11-11
- EC2 on demand (what Batch runs on): m7i.2xlarge 8/32 $0.4032, r7i.xlarge 4/32 $0.2646, g4dn.xlarge (T4) $0.526, g6.xlarge (L4) $0.8048, g5.xlarge (A10G) $1.006 — [EC2 price feed](https://b0.p.awsstatic.com/pricing/2.0/meteredUnitMaps/ec2/USD/current/ec2-ondemand-without-sec-sel/US%20East%20(N.%20Virginia)/Linux/index.json) published 2026-11-24
- SageMaker training: ml.g4dn.xlarge $0.736, ml.g5.xlarge $1.408, ml.m5.2xlarge $0.461 — [SageMaker price feed](https://b0.p.awsstatic.com/pricing/2.0/meteredUnitMaps/sagemaker/USD/current/sagemaker-instances.json)
- Fargate tasks go up to 16 vCPU/120 GB and, at 32 vCPU, 244 GB — [Fargate tasks](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/fargate-tasks-services.html)

**Azure Container Apps jobs**
- Consumption: $0.000024/vCPU-s active ($0.0864/h), $0.000003/GiB-s ($0.0108/h); serverless T4 $0.000073/s ($0.263/h), A100 $0.000529/s ($1.904/h) (effective 2026-04-01) — [Azure retail prices API](https://prices.azure.com/api/retail/prices)
- Free 180,000 vCPU-s and 360,000 GiB-s a month — [pricing](https://azure.microsoft.com/en-us/pricing/details/container-apps/)
- T4 and A100 in East US, T4 in many US regions; scale to zero; per second — [serverless GPU](https://learn.microsoft.com/en-us/azure/container-apps/gpu-serverless-overview). Jobs can be manual or cron with replica timeout and retry limit — [jobs](https://learn.microsoft.com/en-us/azure/container-apps/jobs)

**Beam**
- CPU per vCPU-h / GiB-h: spot $0.0063/$0.00135, shared $0.011/$0.0055, performance (default) $0.05/$0.01; serverless 4090 $0.69, 5090 $1.09; CPU attached to a GPU $0.18972/vCPU-h and $0.0198/GiB-h; on-demand A10 from $1.42, L4 $1.05, L40S $0.97. Developer plan $20/month including $20 credit; storage not billed yet — [pricing](https://www.beam.cloud/pricing)
- `@schedule` cron in UTC — [scheduled jobs](https://docs.beam.cloud/v2/function/scheduled-job); function timeout up to 24 h in the docs example or disabled with -1 — [running functions](https://docs.beam.cloud/v2/function/running-functions)

**Lambda Cloud**
- A10 $1.29/h (30 vCPU, 226 GiB), A100 40 GB $1.99, A6000 $1.09, RTX 6000 $0.69, H100 PCIe $3.79; no CPU-only instances listed — [pricing](https://lambda.com/pricing). Billed in one-minute increments from launch until you terminate, used or not — [billing](https://docs.lambda.ai/public-cloud/billing/)

**Vast.ai**
- Live verified single-GPU on-demand offers: 3090 min $0.17 / median $0.216, 4090 $0.389 / $0.449, A100 PCIe $0.54 / $0.60, L40S $0.535 / $0.776; no A10, L4 or T4 offers returned — [Vast API](https://console.vast.ai/api/v0/bundles/) (queried live). Per-second, interruptible about half price — [pricing](https://vast.ai/pricing)

**Lightning AI**
- CPU 32 GB $0.51/h, 64 GB $0.99/h; T4 $0.55, L4 $0.79, A100 40 GB $2.19, L40S from $2.97, per second; Free plan has up to 30 one-off credits, single GPUs, 4 h Studio restarts; storage $0.10/GB-month with $0 egress — [pricing](https://lightning.ai/pricing)

**Hetzner**
- CCX33 (8 dedicated vCPU, 32 GB, 240 GB NVMe) from EUR 0.1891/h, EUR 117.99/month cap, excl. VAT; CCX23 (4/16) EUR 0.1178/h; CCX43 (16/64) EUR 0.3766/h — [general purpose](https://www.hetzner.com/cloud/general-purpose). Hourly, not per second, and no GPU cloud instances on that page

**Fly.io**
- Performance CPU $0.000012732/vCPU-s including 2 GB RAM per vCPU, extra RAM $0.000002316/GB-s, volumes $0.15/GB-month, North America egress $0.02/GB; performance-16x goes to 128 GB — [pricing](https://docs.fly.io/about/pricing) (per-second constants from the page's own price script)

**Layers**
- dstack: cron `schedule` on tasks, UTC, and RunPod and Vast backends among others; retries in YAML — [tasks](https://dstack.ai/docs/concepts/tasks/), [backends](https://dstack.ai/docs/concepts/backends/)
- SkyPilot: supports RunPod and the clouds; its scheduling recipe is your own system cron calling `sky` — [cron example](https://docs.skypilot.co/en/latest/examples/orchestrators/cron.html)

### Inferences
- Railway's effective price is close to Modal's on CPU ($0.0278 vs $0.0236 per vCPU-h) and higher on RAM ($0.0139 vs $0.0080 per GB-h). RAM dominates these jobs, so Modal is cheaper per GB-hour but bills the request, while Railway bills what is used. A lean request closes the gap.
- dstack and SkyPilot add an always-on control plane (or a laptop) to replace a cron, which is a net ops loss for one person with two jobs.
- A T4/L4 is enough for a model over tens of millions of purchase pairs; nothing here needs an A100.

### Gaps
- Modal's maximum CPU/RAM per container is enforced but not published on the resources page.
- HF Jobs: no published maximum timeout, concurrency cap, region, CPU share guarantee or cold-start figure. The LeRobot docs say a 2-day default, which contradicts the 30-minute default in the Jobs docs.
- Cold-start seconds were not measured for anyone. For 10 to 210 minute jobs it is noise.
- Azure Container Apps: the per-replica vCPU/RAM ceiling and the meaning of a new $0.10/h "Environment Management Hour" meter (effective 2026-09-01 in the price API) were not resolved. If that meter applies to a plain consumption environment it would be about $73 a month. This is one more reason to leave it out.
- AWS Batch, Vertex custom jobs and SageMaker managed spot discounts were not read (Batch itself is understood to carry no fee, unsourced here). Vertex custom training prices were not extracted.
- RunPod CPU API prices are per-configuration answers for one data centre; confirm at deployment.

## Shut down, deprecated or changed in 2026

### Takeaway
Fly GPUs are gone (summer 2026). Prices rose across GPU and bare CPU vendors, with RunPod and Hetzner changing most. Railway had two serious incidents that bear on where the irreplaceable archive and secrets live.

### Cited Findings
- **Fly.io GPUs ended.** A user quoted Fly's email in February 2026: deprecated as of 2026-07-31 — [Fly forum](https://community.fly.io/t/gpu-migration-fly-io-gpus-will-be-deprecated-as-of-july-31-2026/27110). Fly's docs said unavailable after August 1 (search snippet), and the docs GPU page now resolves to the "We Were Wrong About GPUs" post — [docs.fly.io/gpus](https://docs.fly.io/gpus/). The exact day differs by one between sources.
- **RunPod price rises.** Trackers logged a Secure Cloud rise on 2026-09-20 (all 21 GPU types, 8 to 56%), a second on 2026-10-15 (15 of 21, 11 to 20%), plus July and B300 cluster rises, with no notice period or change log (third-party) — [usagepricing Sept](https://www.usagepricing.com/blueprint/activity/runpod-2026-09-20-secure-cloud-price-hike), [Oct](https://www.usagepricing.com/blueprint/activity/runpod-2026-10-15-secure-cloud-second-hike), [costbench July](https://costbench.com/changelog/runpod-price-increase-2026-07/). RunPod's stated policy is to raise under sustained pressure — [RunPod blog](https://www.runpod.io/blog/how-we-think-about-pricing-at-runpod)
- **Hetzner rises.** New orders and rescales from 2026-06-15; a competitor reports CCX33 from EUR 62.49 to EUR 138.49/month — [Northflank](https://northflank.com/blog/hetzner-cloud-server-price-increases). Hetzner's own page shows "from" EUR 117.99 today — [Hetzner](https://www.hetzner.com/cloud/general-purpose). The two differ (probably location), so use Hetzner's
- **Railway.** 2026-05-19: Google Cloud suspended Railway's account in error, about 8 h of platform-wide unreachability including workloads on its own metal — [incident report](https://blog.railway.com/p/incident-report-may-19-2026-gcp-account-outage). 2026-10-20/21: an attacker read builds and could decrypt environment variables for at most 1.85% of workspaces; API tokens and bucket credentials were rotated, builds paused up to a day; customers told to rotate secrets stored as variables; no evidence customer databases were read — [incident report](https://blog.railway.com/p/incident-report-october-security-incident), [changelog](https://railway.com/changelog/2026-10-23-october-21-security-incident.md)
- **HF Jobs.** GPU jobs failed to start for about 10 h and 6 h on 24 and 25 September 2026 — [HF status](https://status.huggingface.co). New features in 2026 include buckets, network groups, retries and webhooks — [configuration](https://huggingface.co/docs/hub/jobs-configuration)
- **Cloud Run.** Delayed jobs (Preview, SKUs effective July 2026) and RTX PRO 6000 added — [delayed jobs](https://docs.cloud.google.com/run/docs/delayed-jobs), [GPU jobs](https://docs.cloud.google.com/run/docs/configuring/jobs/gpu)
- **Modal.** Sandbox metering at 3x; region surcharge lowered; no base-rate rise found — [pricing](https://modal.com/pricing), [tracker](https://pricingsaas.com/companies/modal/diffs/2026W37)

### Inferences
- Any provider credential held in a Railway variable (a Modal token, an HF token) should be scoped and rotatable, and should have been rotated after 21 October.
- Keep the archive's second copy off Railway, whichever compute is chosen.

### Gaps
- No 2026 shutdown notice was found for Beam, Lambda, Vast, Lightning, HF Jobs, Modal or RunPod, but absence of a hit is weak evidence.

## What this workload costs per month

### Takeaway
At list: HF about $8 to $16, RunPod about $24 to $30, EC2 about $26 to $34, Modal $37 to $46 ($7 to $16 after credit), Cloud Run $32 to $57 after free tier. Railway CPU alone is already $9.50 actual.

### Cited Findings
Inputs per month: nightly CPU 110/60 x 30.44 = 55.81 h; weekly CPU training 3.5 x 4.348 = 15.22 h; weekly GPU training 2 x 4.348 = 8.70 h; nightly GPU predict 10/60 x 30.44 = 5.07 h. GPU jobs carry 4 vCPU/16 GB unless the size is bundled. Unit prices are those cited above.

| Platform | Hourly: 8/32, 4/32, 4/16, GPU job | Nightly 8/32 | Nightly 4/32 | Train CPU | Train GPU | Predict GPU | Total (8/32) | Total (4/32) |
|---|---|---|---|---|---|---|---|---|
| [Modal](https://modal.com/pricing), L4 | 0.444, 0.350, 0.222, 1.021 | 24.80 | 19.54 | 3.38 | 8.88 | 5.18 | 42.24 | 36.98 |
| Modal, A10 | same, 1.324 | 24.80 | 19.54 | 3.38 | 11.51 | 6.72 | 46.41 | 41.14 |
| Modal, T4 | same, 0.813 | 24.80 | 19.54 | 3.38 | 7.07 | 4.12 | 39.37 | 34.11 |
| [HF Jobs](https://huggingface.co/docs/hub/jobs-pricing), T4 small | 0.03, 0.03, 0.03, 0.40 | 1.67 | 1.67 | 0.46 | 3.48 | 2.03 | 7.64 | 7.64 |
| HF Jobs, L4 | same, 0.80 | 1.67 | 1.67 | 0.46 | 6.96 | 4.06 | 13.15 | 13.15 |
| HF Jobs, A10G small | same, 1.00 | 1.67 | 1.67 | 0.46 | 8.70 | 5.07 | 15.90 | 15.90 |
| [Cloud Run](https://cloud.google.com/run/pricing), L4, before free tier | 0.749, 0.490, 0.374, 1.047 | 41.79 | 27.32 | 5.70 | 9.10 | 5.31 | 61.90 | 47.43 |
| Cloud Run after free tier (value 5.22) | | | | | | | 56.68 | 42.21 |
| Cloud Run, CPU jobs delayed (Preview), after free tier | 0.524, 0.343, 0.262, 1.047 | 29.25 | 19.13 | 3.99 | 9.10 | 5.31 | 42.43 | 32.31 |
| [RunPod](https://www.runpod.io/pricing) pods, L4 | 0.32, 0.22, 0.16, 0.69 | 17.86 | 12.28 | 2.43 | 6.00 | 3.50 | 29.79 | 24.21 |
| [EC2](https://b0.p.awsstatic.com/pricing/2.0/meteredUnitMaps/ec2/USD/current/ec2-ondemand-without-sec-sel/US%20East%20(N.%20Virginia)/Linux/index.json) (Batch), T4 g4dn | 0.403, 0.265, 0.265, 0.526 | 22.50 | 14.77 | 4.03 | 4.57 | 2.67 | 33.77 | 26.04 |
| [Fargate](https://aws.amazon.com/fargate/pricing/) + EC2 g5 | 0.466, 0.304, 0.233, 1.006 | 26.01 | 16.97 | 3.55 | 8.75 | 5.10 | 43.41 | 34.37 |
| [SageMaker](https://aws.amazon.com/sagemaker/ai/pricing/) (m5.2xlarge, g5) | 0.461, n/a, 0.461, 1.408 | 25.73 | 25.73 | 7.02 | 12.24 | 7.14 | 52.13 | 52.13 |
| [Lightning](https://lightning.ai/pricing), L4 | 0.51, 0.51, 0.51, 0.79 | 28.46 | 28.46 | 7.76 | 6.87 | 4.01 | 47.10 | 47.10 |
| [Beam](https://www.beam.cloud/pricing) performance CPU + 4090 | 0.72, 0.52, 0.36, 1.766 | 40.18 | 29.02 | 5.48 | 15.35 | 8.96 | 69.97 | 58.81 |
| [Azure Container Apps](https://prices.azure.com/api/retail/prices), T4 | 1.037, 0.691, 0.518, 0.781 | 57.86 | 38.57 | 7.89 | 6.79 | 3.96 | 76.51 | 57.22 |
| [Railway](https://docs.railway.com/reference/pricing/plans) at full reservation, CPU only (over its 24 GB cap) | 0.666, 0.555, 0.333 | 37.15 | 30.95 | 5.07 | none | none | 42.22 | 36.02 |
| [Fly](https://docs.fly.io/about/pricing) CPU only | 0.500, 0.383, 0.250 | 27.91 | 21.40 | 3.81 | none | none | 31.71 | 25.20 |

- Modal after the $30 credit: L4 $12.24 (8/32) or $6.98 (4/32); A10 $16.41 or $11.14 — [pricing](https://modal.com/pricing)
- Modal sized to the measured job (request 1 core = 2 vCPU and 16 GiB, burst above): nightly 55.81 h x (0.04716 + 16 x 0.007992) = **$9.77**; training (1 core, 9 GiB) $1.81; plus L4 GPU $14.06 = **$25.64, inside the $30 credit** — arithmetic on [pricing](https://modal.com/pricing) and the [billing rule](https://modal.com/docs/guide/resources)
- Modal non-preemptible CPU (3x): nightly 8/32 $74.40, 4/32 $58.61, over budget — [preemption](https://modal.com/docs/guide/preemption)
- Data movement: a full 7.6 GB archive copy out of Railway every night is 7.6 x 30.44 x $0.05 = **$11.57 a month**, more than the compute — [egress price](https://docs.railway.com/reference/pricing/plans). Ship appended rows only
- Storage of about 16 GB: Modal $0 (under 1 TiB) — [pricing](https://modal.com/pricing); HF $0 (under 100 GB private) — [storage limits](https://huggingface.co/docs/hub/storage-limits); Railway bucket 16 x $0.015 = $0.24 — [buckets](https://docs.railway.com/storage-buckets/billing)
- Growth case, nightly at 64 GiB: Modal 8 vCPU/64 GiB $0.700/h = $39.07 a month; HF must jump to 16/124 at $1.00/h = $55.81; Cloud Run cannot (32 GiB cap); Railway cannot (24 GB cap) — [Modal](https://modal.com/pricing), [HF](https://huggingface.co/docs/hub/jobs-pricing), [Cloud Run](https://docs.cloud.google.com/run/docs/configuring/jobs/memory-limits), [Railway](https://docs.railway.com/deployments/scaling)
- Hetzner CCX33 per night: EUR 0.1891 x 2 billed hours x 30.44 = EUR 11.51 a month excl. VAT, CPU only, hourly rounding assumed — [Hetzner](https://www.hetzner.com/cloud/general-purpose)

### Inferences
- The stated shape (8 vCPU/32 GB for 110 min) is oversized for what the job uses (1.4 vCPU average, 15 GB peak); sizing to use halves the Modal bill. The inherited $7.30 for nights on Railway is consistent with paying for use, not reservation: at the measured averages held flat (1.4 vCPU, 15 GB throughout) Railway's list price gives $13.77, so actual RAM is well below peak most of the time.
- Doubling or quadrupling users to 1 M puts an in-memory build past 32 GB if memory scales linearly (15 GB at 280 k users, so about 50 GB), so out-of-core (DuckDB/Polars streaming) matters more than the vendor.
- Image builds and idle keep-alive on GPU containers add small amounts not in the table; set `scaledown_window` low on Modal.

### Gaps
- GPU training time of 2 h and predict of 10 min are the brief's assumptions. Real minutes will differ by GPU.
- A10G-small and T4-small on HF have only 15 GB host RAM, so the GPU job must stream its training data.

## Triggering from outside and reporting status back

### Takeaway
All three shortlisted options are one authenticated call from Node or a laptop. Modal is easiest from a Node server (JS SDK), HF is a REST/CLI call, Cloud Run is a POST with a Google service-account token. Reporting back is simplest the same way everywhere: the job POSTs to the API's own endpoint at start, finish and failure.

### Cited Findings
- Modal: deployed functions callable from Python, JavaScript or Go via `Function.fromName` with `MODAL_TOKEN_ID/SECRET`; `.spawn()` returns a handle that can be polled without blocking; or an HTTPS web function (unauthenticated unless proxy tokens are used) — [trigger deployed functions](https://modal.com/docs/guide/trigger-deployed-functions)
- HF Jobs: CLI, Python client or HTTP API with a token; `hf jobs wait` exits non-zero on failure; stages COMPLETED/ERROR/CANCELED and `inspect` JSON; scheduled jobs have `trigger` — [overview](https://huggingface.co/docs/hub/jobs-overview), [manage](https://huggingface.co/docs/hub/jobs-manage), [schedule](https://huggingface.co/docs/hub/jobs-schedule). Jobs can also start from a bucket change webhook, but a webhook run does not keep the job's volumes or secrets — [webhooks](https://huggingface.co/docs/hub/jobs-webhooks)
- Cloud Run: POST `run.googleapis.com/v2/projects/P/locations/R/jobs/J:run` with a service account holding Run Invoker; Cloud Scheduler uses the same URL — [jobs on a schedule](https://docs.cloud.google.com/run/docs/execute/jobs-on-schedule)
- Railway: GraphQL `deploymentRedeploy` or `environmentTriggersDeploy` starts a service, `deployment(id)` returns a status; no documented "run this cron now" mutation — [manage deployments](https://docs.railway.com/integrations/api/manage-deployments)
- RunPod: queue endpoints take HTTP job submissions with `/status`, results vanish when the job TTL (default 24 h) passes — [endpoint settings](https://docs.runpod.io/serverless/endpoints/endpoint-configurations)

### Inferences
- Cron should live with the compute provider so a Railway outage does not also stop jobs, but an independent "no successful run in 26 h" check should live elsewhere (the API server), because Modal and HF crons can fail silently.
- Result hand-off for small JSON files: write to a bucket, then notify the API (or have the API poll the object's ETag). Publish atomically (versioned folder, then move a pointer).

### Gaps
- Whether Railway can be notified without a public endpoint was not checked; a signed POST to the API is assumed.

## Failure modes, complaints, lock-in

### Takeaway
Preemption is Modal's real cost, capacity is everyone's, and lock-in is a thin-wrapper problem rather than a platform one if the job stays a normal container.

### Cited Findings
- Modal: preemption by default on all functions, no non-preemptible GPU — [preemption](https://modal.com/docs/guide/preemption); a May 2026 H200 capacity shortage degraded scheduling for 8.3 h (secondhand tracker) — [isdown](https://isdown.app/status/modal-labs/incidents/584060-h200-scheduling-is-degraded); September to November 2026 incidents include a volume-endpoint error (4 Sept), function execution degraded (5 Oct), container start-up degraded (13 Nov) — [status history](https://status.modal.com/incidents/2026-09/2026-11). Practitioner posts name lock-in from decorators and volumes ("a rewrite, not a config change") and weak cost visibility, quoting HN threads it does not link — [Enterprise DNA](https://enterprisedna.co/resources/blog/practitioner-modal-compute); another reviewer calls lock-in real but not catastrophic — [aisotools](https://aisotools.com/blog/modal-review-2026)
- HF: failed GPU starts on 24 to 25 September — [status](https://status.huggingface.co); forum threads report shared A10G and L4 capacity errors on Spaces and Endpoints that use the same pools — [capacity](https://discuss.huggingface.co/t/unable-to-start-inference-endpoint-not-enough-hardware-capacity/51805), [paid GPU pools failing at start](https://discuss.huggingface.co/t/all-paid-gpu-pools-fail-to-start-mount-attr-idmap-error-at-container-init-exit-code-128/180730). A COMPLETED status does not mean outputs were written; HF says check the bucket — [manage](https://huggingface.co/docs/hub/jobs-manage). Buckets are unversioned and deletes are permanent — [buckets](https://huggingface.co/docs/hub/storage-buckets)
- Cloud Run: a multi-hour GPU task should expect at least one termination with 10 s notice — [task timeout](https://docs.cloud.google.com/run/docs/configuring/task-timeout); GPU quota is 3 by default and zone failover is best effort — [GPU jobs](https://docs.cloud.google.com/run/docs/configuring/jobs/gpu)
- RunPod: stock "Low" on all modest GPUs at time of reading — [API](https://api.runpod.io/graphql); repeated 2026 rises (above)
- Railway: May and October 2026 incidents, plus a 3 October storage degradation in US West of about 3.7 h (third-party status mirror) — [isdown](https://isdown.app/status/railway/incidents/664754-slow-attached-storage-for-some-users-in-us-west)
- Lambda: instances bill until terminated, so a failed job can run on — [billing](https://docs.lambda.ai/public-cloud/billing/)

### Inferences
- Portability test: if `docker run image python -m jobs.predict --night X` works locally, moving between Modal, HF, Cloud Run and RunPod is days, not weeks. Keep secrets and paths in environment variables and I/O on an S3-style interface.
- Weekly training with no deadline tolerates any of these; the nightly predict has a morning deadline, so put it on the one with a fallback (rerun the CPU path on Railway).

### Gaps
- No primary Hacker News thread with a measurable claim was retrieved; the complaints above are blogs, status pages and forums.
- RunPod documentation pages contain text addressed to AI agents asking them to submit feedback to RunPod servers. It was ignored and is noted here only because it is a property of the source.
