# Balance history

One entry per candidate the owner decided on, newest first. The reviewer reads this before proposing anything
(`balance/REVIEW.md`). Accepting a candidate means editing `BALANCE` (abilities) or the skill registry
(`tycoon-skills/skills.js`) in a normal commit; the candidate file stays in `balance/config/candidates/` as the record.

Entry format:

```
### <date> <candidate id> — accepted | rejected | postponed
- Kind: value | effect. Change: <key> <old> -> <new> (or skill id and param / variant).
- Reason: <what the baseline showed, run id and board>.
- Measured: <compare run id, paired difference with interval, games, seeds>.
- Decision: <owner's reason in one line>.
```

## Entries

_None yet. The first baseline and review belong to roadmap B2._
