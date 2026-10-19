import time, platform, numpy as np, torch
print(platform.machine(), np.__version__, torch.__version__, torch.get_num_threads())
np.show_config() if False else None
for n in (2000, 4000):
    A = np.random.rand(n, n); A = A @ A.T
    t=time.time(); np.linalg.eigh(A); print("np eigh", n, round(time.time()-t,1))
    t=time.time(); torch.linalg.eigh(torch.from_numpy(A)); print("torch eigh f64", n, round(time.time()-t,1))
    t=time.time(); torch.linalg.eigh(torch.from_numpy(A).float()); print("torch eigh f32", n, round(time.time()-t,1))
    t=time.time(); np.linalg.inv(A); print("np inv", n, round(time.time()-t,1))
    t=time.time(); torch.linalg.inv(torch.from_numpy(A).float()); print("torch inv f32", n, round(time.time()-t,1))
