# The shipped 012 ranker against two-window popularity on the person (album, pre-ship, strict, origin-level)

- `012|l2=0.01,steps=120`: R@20 0.56, R@100 0.97, AUC 66.02, reach 19.0
  - recall@20: `pop2|w=30,g=0.5` minus 012 +1.48 [-0.54, +3.79]
  - recall@100: `pop2|w=30,g=0.5` minus 012 +3.75 [-0.26, +8.04]
  - auc: `pop2|w=60,g=2` minus 012 +9.31 [+1.61, +16.14]
  - recall@100: `pop|w=60` minus 012 +2.76 [-0.92, +6.66]
- `012|l2=1,steps=120`: R@20 0.45, R@100 0.45, AUC 68.82, reach 19.0
  - recall@20: `pop2|w=30,g=0.5` minus 012 +1.60 [-0.29, +3.79]
  - recall@100: `pop2|w=30,g=0.5` minus 012 +4.27 [+1.13, +8.07]
  - auc: `pop2|w=60,g=2` minus 012 +6.50 [-1.92, +14.25]
  - recall@100: `pop|w=60` minus 012 +3.28 [+0.40, +6.80]
recall@20 pop|w=120 minus 012 shipped +0.87 [+0.53, +1.29]
recall@100 pop|w=60 minus 012 shipped +2.09 [+1.30, +2.97]
auc pop|w=730 minus 012 shipped +22.92 [+21.13, +24.70]
