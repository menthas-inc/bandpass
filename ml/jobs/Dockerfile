# The jobs' image (spec 022; Modal builds it from ml/jobs/app.py, from the repo root): Python for the night and the training
# (the dataset build, the recommender, the scenes, the index) and Node for the server's own bucket and seal code they call.
# CPU only. Moved here from server/Dockerfile at slice D. Since spec 025 it holds torch's CPU build: the night's last step
# runs the candidate model forward for the vectors (ml/jobs/cg.py); the weekly training has an image of its own (Dockerfile.gpu).
FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 libstdc++6 && rm -rf /var/lib/apt/lists/*
COPY --from=node:22-slim /usr/local/bin/node /usr/local/bin/node
RUN pip install --no-cache-dir numpy==2.5.4 pandas==3.0.6 pyarrow==26.0.0 scipy==1.18.1 scikit-learn==1.9.1 lightgbm==4.7.0 igraph==1.0.0 leidenalg==0.12.0 duckdb==2.0.1
# Spec 025: the candidate model, forward only. The CPU build first, so lightning finds torch there and brings no CUDA with it.
RUN pip install --no-cache-dir torch==2.15.0 --index-url https://download.pytorch.org/whl/cpu && pip install --no-cache-dir lightning==2.6.6 safetensors==0.8.0
RUN python -c "import torch, lightning, safetensors; assert not torch.cuda.is_available()"
# The build fails here, not three hours into a night, when a package the training needs is missing (2026-11-19: the
# ranker's class needs scikit-learn, and only a night that trains reaches it).
RUN python -c "import lightgbm, igraph, leidenalg, scipy.linalg, pandas, pyarrow; lightgbm.LGBMRanker(objective='lambdarank')"
WORKDIR /app
COPY server/ server/
COPY ml/lib/ ml/lib/
COPY ml/dataset/ ml/dataset/
COPY ml/local/ ml/local/
COPY ml/jobs/ ml/jobs/
COPY ml/cg/ ml/cg/
COPY ml/research/lead/scenes/ ml/research/lead/scenes/
COPY ml/research/scenes2/cut.py ml/research/scenes2/cut.py
COPY ml/service/nightly-server.sh ml/service/nightly-server.sh
COPY ml/service/numerics.sh ml/service/numerics.sh
# Spec 020: the night's last step is in the image and imports with the pinned packages.
RUN python -c "import sys; sys.path.insert(0, 'ml/dataset'); import like_index"
# Spec 025: the vectors step is in the image and imports with the pinned packages.
RUN python -c "import sys; sys.path[:0] = ['ml/jobs', 'ml/cg', 'ml/local']; import cg, run, data, model"
RUN python -c "import sys; sys.path.insert(0, 'ml/local'); import follow"
# Spec 031: the scenes atlas's weekly placement and nightly cuts are in the image and import with the pinned packages.
RUN python -c "import sys; sys.path.insert(0, 'ml/jobs'); import scenes2"
