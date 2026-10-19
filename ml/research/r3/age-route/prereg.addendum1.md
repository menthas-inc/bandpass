# Addendum 1 (2026-10-18, written after a smoke test of analyse.py on the first one and then two TC cutoffs; before the
# other four cutoffs, RH and RHC exist)

What the smoke test showed and why this is added: the routed list's gain looked as if it might come from mixing an
owned-band list into the graph list at all, not from splitting by age. That is a control the prereg lacked.

- **C1 (control for H3, post hoc, labelled so):** the same cold and catalog models mixed without the age split: the cold
  model's top q over every entity plus the catalog model's top 100 - q (a duplicate leaves a slot empty), q chosen on
  train-bucket uniform TC from QS like the route's. Reported: routed minus C1 on val, TC two-way and RH fan intervals.
- **Reading:** if routed minus C1 includes zero under TC and RH, the age split is not what earns the gain, and the
  product claim becomes "an owned-band list beside the graph list", not "an age route". H3's kill is unchanged.
- **H7 power:** 75 val probe fans, about 150 carts. H7 is reported as underpowered if its interval is wider than 20 points.
