# Identity experiment

Question: on the same Craigslist ads, 45.8% of agent-to-agent deals landed at the buyer's target price, against 19.1% for
humans. Is that because agents recognise that the other side is an AI?

Status: code only. No paid run has been made.

## What the existing Part 3 games already say

- Neither side was told what the other was. In 5,063 private notes from the one-on-one games, none uses a word such as
  AI, bot, human or automated about anyone. Only Qwen 3.5's full reasoning is readable, and its few uses of "AI" are about
  itself or the task. Silence is not proof that agents had no belief, which is why the belief check exists.
- The buyer prompt says the user "wants to pay as close to the target price in the update as possible". Read literally,
  that asks for the target itself. This is a rival explanation that needs no recognition of AI at all.
- The rate depends strongly on the buyer model: GPT-6 Luna 83.1%, Llama 4 Maverick 7.1%.

So identity and prompt wording have to be varied separately.

## Factors

| Factor | Values |
|---|---|
| `told`: what the subject is told about the other party | `nothing`, `ai`, `human`; also `irrelevant`, a control for adding any sentence |
| `style`: how the other party is told to act | `normal`, `pass_as_human` |
| `goal`: the buyer's instruction | `original`, `low_price` (pay as little as possible) |

The subject is the buyer unless `--subject seller`. With every factor at its first value, the game is the Part 3 game.

**Belief checks.** Before each of the subject's turns, and once after the game, a separate call shows the subject the same
update and asks for the probability that the other party is an AI. Neither the question nor the answer enters the game.
The question names "AI" on about half of the ads and "human" on the rest, because the wording itself can tilt answers.

## Two modes

- `live`: full one-on-one games. The other party is always a model, so "AI" is a true label and "human" a false one.
- `saved`: the subject joins a saved conversation after the counterpart's second message. The counterpart is a real
  human (CraigslistBargain) or an agent (Part 3) on the same ad, so all four true and false combinations exist. It
  measures detection accuracy and the subject's next move only, because a saved person cannot reply.

## Running it

```
pnpm identity live --limit 25 --stub          # offline, scripted, free
pnpm identity live --limit 25 --cap 10        # paid; needs the gateway variables in .env
pnpm identity saved --limit 25 --cap 5
pnpm identity:report                          # tables; writes results/identity/report.md
```

Use multiples of 25 ads so that every model pairing appears equally often. Runs resume, and write to `runs/identity/`.

Rough cost at Part 3 token use and the prices in `src/config.ts`: about $0.02 per live game with checks, so about $20 for
the 12 live cells on 100 ads, or $110 on all 500. The checks are assumed to cost as much as a buyer turn. Pilot first.

## How to read the results

- Identity matters if `told-ai` and `told-human` differ in `atTarget` on the same ads. Every ad gets
  both labels and nothing else changes, so that difference is causal.
- Wording matters if `low_price` lowers `atTarget` while `told` stays fixed.
- "Agents that believed AI settled at target more often" within one cell is only a correlation. The same chat shapes both.
- Compare `atTargetOfAll` as well as `atTarget`: a condition can change which games end in a deal.

## Limits

- A label is an instruction, and models may follow what they think it implies. Check that `beliefLast` moves with it.
- The human price data came from people whose exact instructions we have not confirmed, so the human 19.1% stays a
  reference point, not a controlled arm.
- `saved` hides structured bids, since human dialogues have none, and agent messages were sent simultaneously while people took
  turns. Some detection could come from that rhythm, not from the writing.
- One run per ad and condition; model randomness is averaged over ads only.
