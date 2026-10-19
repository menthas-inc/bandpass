# The research agents' Python: CPU only (Docker on a Mac has no GPU). Run through ml/bin/py.
FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends build-essential && rm -rf /var/lib/apt/lists/*
RUN pip install --no-cache-dir --index-url https://download.pytorch.org/whl/cpu torch \
 && pip install --no-cache-dir numpy pandas pyarrow duckdb scipy scikit-learn networkx implicit lightgbm \
      sentence-transformers torch_geometric matplotlib tqdm
WORKDIR /work
