# Test plan

## (a) Day-one experiment: two phones at one table
Put two phones on the same table, both joined to one room in open mode. One person speaks normally.

- If **both phones caption the same speaker** (the other's mic picks up the voice), **push-to-talk becomes the default mode**.
- If each phone captions only its own owner reliably, open mode stays the default.

Record the result and the date in the results table below.

## (b) Real-room test
3 people, about 10 minutes each run, natural conversation at a table, one device each.

1. Run once in **open** mode.
2. Run once in **push-to-talk** mode.
3. Read the consent script ([CONSENT.md](CONSENT.md)) first.
4. Afterwards ask the two questions in the table and read the CloudWatch dashboard.

## (c) Targets
| Measure | Target |
| --- | --- |
| Caption delay | median under 2 s |
| Partial delay | under 1 s |
| Wrong speaker | under 5% of turns |
| Duplicates in push-to-talk | zero |

## (d) Results
| Mode | Median caption delay | Wrong-speaker taps | Duplicates | Could you tell who spoke? | Could you reply in time? |
| --- | --- | --- | --- | --- | --- |
| Open | | | | | |
| Push-to-talk | | | | | |
