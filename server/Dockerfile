# The Bandpass server (spec 006). Built from the repo root: docker build -f server/Dockerfile .
# Node for the server (node:sqlite needs 22.13 or later) and Python for the nightly it runs as a child (slice C): the
# dataset build, the recommender and the scenes, the same files the Mac runs. CPU only; no torch.
# Runs as root because a Railway volume is mounted root-owned (accepted 2026-11-18: the image holds the server's and the
# nightly's own files and pinned packages, nothing else).
FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 libstdc++6 && rm -rf /var/lib/apt/lists/*
COPY --from=node:22-slim /usr/local/bin/node /usr/local/bin/node
RUN pip install --no-cache-dir numpy==2.5.4 pandas==3.0.6 pyarrow==26.0.0 scipy==1.18.1 scikit-learn==1.9.1 lightgbm==4.7.0 igraph==1.0.0 leidenalg==0.12.0
# The build fails here, not three hours into a night, when a package the training needs is missing (2026-11-19: the
# ranker's class needs scikit-learn, and only a night that trains reaches it).
RUN python -c "import lightgbm, igraph, leidenalg, scipy.linalg, pandas, pyarrow; lightgbm.LGBMRanker(objective='lambdarank')"
WORKDIR /app
COPY server/ server/
COPY ml/lib/ ml/lib/
COPY ml/dataset/ ml/dataset/
COPY ml/local/ ml/local/
COPY ml/jobs/ ml/jobs/
COPY ml/research/lead/scenes/ ml/research/lead/scenes/
COPY ml/service/nightly-server.sh ml/service/nightly-server.sh
COPY ml/service/numerics.sh ml/service/numerics.sh
# Spec 020: the night's last step is in the image and imports with the pinned packages.
RUN python -c "import sys; sys.path.insert(0, 'ml/dataset'); import like_index"
ENV DATA_DIR=/data
CMD ["node", "server/main.mjs"]
