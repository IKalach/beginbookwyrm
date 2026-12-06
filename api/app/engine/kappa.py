"""Quadratic weighted kappa for grader calibration (US-31, ST-26). Landis & Koch (1977) treat 0.61+ as substantial."""


def weighted_kappa(a: list[int], b: list[int], levels=(1, 2, 3, 4)) -> float:
    pairs = [(x, y) for x, y in zip(a, b) if x is not None and y is not None]
    if not pairs:
        return 0.0
    k = len(levels); idx = {l: i for i, l in enumerate(levels)}; n = len(pairs)
    O = [[0.0] * k for _ in range(k)]
    for x, y in pairs:
        O[idx[x]][idx[y]] += 1
    ra = [sum(O[i]) for i in range(k)]; rb = [sum(O[i][j] for i in range(k)) for j in range(k)]
    num = den = 0.0
    for i in range(k):
        for j in range(k):
            w = ((i - j) ** 2) / ((k - 1) ** 2)
            num += w * O[i][j]
            den += w * ra[i] * rb[j] / n
    return 1.0 if den == 0 else round(1 - num / den, 3)
