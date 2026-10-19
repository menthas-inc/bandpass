# Earlier pins, as prefixes of the live database (2026-10-18)

The crawl database only appends to `responses`; each snapshot below was verified to hold exactly the live rows with `id <= max_id`, then removed to keep one current snapshot (the person's call). Rebuild one with:

    sqlite3 ml/data/crawl.db "ATTACH 'pin.db' AS p; CREATE TABLE p.responses AS SELECT * FROM responses WHERE id <= <max_id>;"

| snapshot | responses | max_id |
| --- | --- | --- |
| crawl-20261017T150246.db | 628 | 628 |
| crawl-20261017T150823.db | 912 | 912 |
| crawl-20261017T152906.db | 2087 | 2087 |
| crawl-20261017T154616.db | 2972 | 2972 |
| crawl-20261017T160025.db | 3515 | 3515 |
| crawl-20261017T161037.db | 4011 | 4011 |
| crawl-20261017T184704.db | 4753 | 4753 |
| crawl-20261017T193505.db | 6422 | 6422 |
| crawl-20261017T194316.db | 6874 | 6874 |
| crawl-20261017T194515.db | 6978 | 6978 |
| crawl-20261017T194849.db | 7134 | 7134 |
| crawl-20261017T200715.db | 8136 | 8136 |
| crawl-20261017T200735.db | 8153 | 8153 |
| crawl-20261017T222218.db | 11140 | 11140 |
| crawl-20261017T230832.db | 13464 | 13464 |
| crawl-20261017T230857.db | 13465 | 13465 |
| crawl-20261017T233053.db | 13467 | 13467 |
| crawl-20261018T004154.db | 15793 | 15793 |
| crawl-20261018T010212.db | 16892 | 16892 |
| crawl-20261018T024118.db | 22425 | 22425 |
| crawl-20261018T041843.db | 23741 | 23741 |
| crawl-20261018T183556.db | 65594 | 65594 |  round 3's pin; removed 2026-10-19
| crawl-20261018T204615.db | 68812 | 68812 |  dataset v2's source; removed 2026-10-19
| crawl-20261019T015804.db | 76772 | 76772 |  removed 2026-10-19
| crawl-20261019T093224.db | 110385 | 110385 |  removed 2026-10-19 (compaction; prefix of the compacted crawl.db) |
