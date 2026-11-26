# Sourced by the night (nightly-server.sh) and the training job (ml/jobs/train.py), so both run on one baseline whatever the machine
# (022): numpy's AVX-512 paths sort ties and round floats otherwise than its AVX2 ones, so a release gave other lists and scenes on a
# CPU without them (2026-11-26). numpy as on x86-64-v3, OpenBLAS's kernels as on Haswell; a value already set is kept.
if [ "$(uname -m)" = x86_64 ]; then
  [ -n "${NPY_DISABLE_CPU_FEATURES+x}" ] || export NPY_DISABLE_CPU_FEATURES="$(python -c 'from numpy._core._multiarray_umath import __cpu_features__ as f, __cpu_dispatch__ as d; print(" ".join(k for k in d if k not in ("X86_V2", "X86_V3") and f.get(k)))')"
  export OPENBLAS_CORETYPE="${OPENBLAS_CORETYPE:-Haswell}"
fi
