# Feature Request: Find Your Fraction

New widget called "Find Your Fraction".

## Widget

### Input

slider + numeric input between 0 and 1 (exclusive)

### Output

3 fractions, closest to input value and satisfying

1. denominator between 1 - 10
2. denominator between 11 - 100
3. denominator between 101 - 1000

Each fraction should be on it's own row and each accompanied with columns denoting their absolute and relative error, where

- absolute - difference between input value and fraction value
- relative - ratio of absolute error to input value

## Notes

- the fractions (the 3 answers) should be well-formatted, better than just text
- the absolute error column should always be shown in scientific notation
