# S7: the 012 port's cut, every album validation fan at T1 (non-strict)

327 cases, 10930 targets.

- targets in the pool before the cut: 37.5% (pooled); per-case mean 37.2 [34.8, 39.9]
- after the 1,000 cut: 3.8% (pooled); per-case mean 4.1 [3.4, 4.7]
- each feature's variance / the prior's variance in the pool (mean over cases): walk 0.009, social 0.000, ownBand 0.002, nbBand 0.012, ownLabel 0.000, nbLabel 0.005, ownGenre 0.010, nbGenre 0.752
- targets kept by the cut when the feature is left out of the prior (pooled %): walk 3.1, social 3.8, ownBand 3.6, nbBand 4.1, ownLabel 3.7, nbLabel 3.7, ownGenre 3.8, nbGenre 3.8
- targets kept by a cut on the feature alone (pooled %): walk 3.5, social 1.5, ownBand 3.2, nbBand 2.2, ownLabel 2.4, nbLabel 2.8, ownGenre 1.7, nbGenre 1.7
- share of the 1,000 cut that is the person's own entities (removed later by evalkit): mean 27.9%
- after a cut that first drops the person's entities: 4.9% (pooled); by the walk alone: 7.3%
