# 03 – Formula Language

The scoring formula is evaluated **once per contestant** to produce that contestant's final score.
It is parsed by a small, whitelisted recursive-descent parser (`shared/formula`) – never by
`eval`, `Function`, or SQL. The visual builder and the manual editor both produce and read this
same text format, and the same engine is used for preview (browser) and official tallying (server).

## Variables

Variables are generated from the competition's actual configuration (`n` = judge number,
`m` = criterion code number). Names are case-insensitive.

| Variable | Meaning |
|---|---|
| `Jn_Cm` | Score given by judge *n* for criterion *m* |
| `Jn` | Total of judge *n* (sum of that judge's criterion scores) |
| `Cm_AVG` | Average of criterion *m* across **submitted** judges |
| `Cm_SUM` | Sum of criterion *m* across submitted judges |
| `Cm_MAX` | Configured maximum score of criterion *m* |
| `Cm_WEIGHT` | Configured percentage allocation of criterion *m* (only if set) |
| `JUDGES` | Number of judges whose sheets are submitted |

## Operators and precedence (high → low)

| Operator | Meaning |
|---|---|
| `( … )` | Grouping |
| unary `-`, `+` | Negation |
| `*`, `/` | Multiply, divide (left-associative) |
| `+`, `-` | Add, subtract (left-associative) |

Numbers: `12`, `0.4`, `.25`. No other symbols are accepted.

## Functions

| Function | Meaning |
|---|---|
| `sum(a, b, …)` | Sum of the arguments |
| `avg(a, b, …)` | Average of the arguments |
| `min(a, b, …)` | Smallest argument |
| `max(a, b, …)` | Largest argument |
| `round(x, d)` | Round `x` to `d` decimal places (0–6) |
| `abs(x)` | Absolute value |

## Missing values

A judge who has not submitted their sheet produces *missing* values for `Jn` and `Jn_Cm`.

* `sum`, `avg`, `min`, `max` **skip** missing arguments (if all are missing the result is missing).
* Any other use of a missing value (e.g. `J3 + 1`) makes the contestant's result
  **not computable**; the tally shows the reason and the contestant is not ranked.
* Division by zero is reported as not computable.

## Examples (illustrative only – not predefined)

```
(J1 + J2 + J3) / 3
avg(J1, J2, J3)
(C1_AVG * 0.40) + (C2_AVG * 0.35) + (C3_AVG * 0.25)
sum(C1_AVG / C1_MAX * C1_WEIGHT, C2_AVG / C2_MAX * C2_WEIGHT)
```
