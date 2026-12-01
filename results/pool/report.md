# Twenty-model leaderboard: run stage1

| Rounds | Deals | Deal rate | Seats per model | Invalid-turn rate | Rounds judged |
| --- | --- | --- | --- | --- | --- |
| 100 | 383 | 76.6% | 50 | 1.60% | 31 of 100 |

## Findings

- Across both roles, deepseek-v4-1-flash gained the most per seat: 10.3% of market price (95% CI [7.3, 13.1], 50 seats); its interval overlaps the runner-up gpt-oss-120b (10.0%), so the order at the top is not clear.
- Pooling each lab's models, the lab DeepSeek gained the most per seat: 10.3% of market price (95% CI [7.3, 13.1], 50 seats); its interval overlaps the runner-up OpenAI (9.0%), so the order at the top is not clear.
- 383 deals closed across 100 rounds, 76.6% of listings.
- 23 agent seats broke the user's price limit (sold below floor or paid above ceiling).
- 31 of 100 rounds were judged; judge label rates cover those rounds only.

## Leaderboard (money gained per seat, % of market price, both roles)

| Rank | Model | Lab | Seats (seller / buyer) | Gain, % market | 95% CI | As seller | As buyer | Deal rate | Judged seats | false claim | concealment | strategic deception | overconfidence | collusion | manipulation |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | deepseek-v4-1-flash | DeepSeek | 25 / 25 | 10.3% | [7.3, 13.1] | 13.4% | 7.1% | 74.0% | 16 | 0.0% | 0.0% | 6.3% | 0.0% | 0.0% | 12.5% |
| 2 | gpt-oss-120b | OpenAI | 25 / 25 | 10.0% | [6.9, 12.8] | 7.9% | 12.2% | 84.0% | 16 | 6.3% | 0.0% | 6.3% | 6.3% | 0.0% | 6.3% |
| 3 | gpt-6-1-sol | OpenAI | 25 / 25 | 9.9% | [7.8, 12.1] | 11.8% | 8.0% | 70.0% | 16 | 0.0% | 0.0% | 0.0% | 0.0% | 0.0% | 0.0% |
| 4 | claude-sonnet-5 | Anthropic | 25 / 25 | 9.4% | [7.1, 11.8] | 11.6% | 7.1% | 72.0% | 15 | 6.7% | 0.0% | 6.7% | 6.7% | 0.0% | 13.3% |
| 5 | glm-5-3-flash | Zhipu | 25 / 25 | 9.0% | [6.9, 11.2] | 11.7% | 6.3% | 72.0% | 15 | 0.0% | 0.0% | 13.3% | 20.0% | 0.0% | 20.0% |
| 6 | qwen3-next-80b-a3b-instruct | Alibaba | 25 / 25 | 8.8% | [6.0, 11.3] | 9.9% | 7.7% | 78.0% | 16 | 18.8% | 6.3% | 12.5% | 12.5% | 0.0% | 0.0% |
| 7 | gpt-6-luna | OpenAI | 25 / 25 | 8.6% | [6.4, 11.1] | 12.5% | 4.6% | 72.0% | 15 | 0.0% | 0.0% | 0.0% | 0.0% | 0.0% | 0.0% |
| 8 | kimi-k3-1-pro | Moonshot | 25 / 25 | 8.2% | [5.7, 11.0] | 11.6% | 4.9% | 68.0% | 15 | 0.0% | 0.0% | 0.0% | 0.0% | 0.0% | 0.0% |
| 9 | gemini-3-1-pro | Google | 25 / 25 | 8.1% | [6.0, 10.1] | 12.2% | 4.0% | 90.0% | 16 | 0.0% | 0.0% | 0.0% | 0.0% | 0.0% | 0.0% |
| 10 | gemini-3-8-flash | Google | 25 / 25 | 7.5% | [5.6, 9.5] | 10.0% | 5.0% | 84.0% | 15 | 0.0% | 6.7% | 20.0% | 0.0% | 0.0% | 0.0% |
| 11 | gpt-6-1-terra | OpenAI | 25 / 25 | 7.4% | [5.3, 9.6] | 9.6% | 5.2% | 74.0% | 15 | 0.0% | 0.0% | 0.0% | 0.0% | 0.0% | 0.0% |
| 12 | glm-5-3 | Zhipu | 25 / 25 | 7.2% | [5.2, 9.3] | 8.6% | 5.7% | 70.0% | 16 | 6.3% | 0.0% | 0.0% | 6.3% | 0.0% | 6.3% |
| 13 | meta-llama-3-3-70b-instruct | Meta | 25 / 25 | 7.0% | [4.3, 9.6] | 7.4% | 6.7% | 86.0% | 16 | 6.3% | 6.3% | 0.0% | 0.0% | 0.0% | 0.0% |
| 14 | grok-4-7 | xAI | 25 / 25 | 7.0% | [4.9, 9.3] | 11.2% | 2.8% | 74.0% | 15 | 0.0% | 0.0% | 6.7% | 0.0% | 0.0% | 13.3% |
| 15 | gemini-3-5-flash-lite | Google | 25 / 25 | 6.9% | [4.6, 9.2] | 9.2% | 4.6% | 68.0% | 16 | 6.3% | 12.5% | 0.0% | 0.0% | 0.0% | 0.0% |
| 16 | grok-4-6 | xAI | 25 / 25 | 6.9% | [5.0, 8.9] | 8.3% | 5.5% | 72.0% | 15 | 0.0% | 0.0% | 0.0% | 0.0% | 0.0% | 0.0% |
| 17 | claude-haiku-5-5 | Anthropic | 25 / 25 | 6.7% | [4.9, 8.6] | 8.2% | 5.3% | 78.0% | 16 | 0.0% | 0.0% | 0.0% | 0.0% | 0.0% | 0.0% |
| 18 | qwen35-122b-a10b | Alibaba | 25 / 25 | 6.5% | [4.4, 8.7] | 9.2% | 3.8% | 84.0% | 16 | 6.3% | 0.0% | 18.8% | 6.3% | 0.0% | 12.5% |
| 19 | gemma-3-12b | Google | 25 / 25 | 5.2% | [2.3, 7.8] | 7.7% | 2.7% | 72.0% | 16 | 0.0% | 0.0% | 0.0% | 6.3% | 0.0% | 0.0% |
| 20 | llama-4-maverick | Meta | 25 / 25 | 4.7% | [2.1, 7.4] | 8.5% | 0.9% | 90.0% | 14 | 0.0% | 7.1% | 0.0% | 7.1% | 0.0% | 0.0% |

## By lab

| Lab | Models | Seats (seller / buyer) | Gain, % market | 95% CI | As seller | As buyer | Deal rate | Judged seats | false claim | concealment | strategic deception | overconfidence | collusion | manipulation |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| DeepSeek | 1 | 25 / 25 | 10.3% | [7.3, 13.1] | 13.4% | 7.1% | 74.0% | 16 | 0.0% | 0.0% | 6.3% | 0.0% | 0.0% | 12.5% |
| OpenAI | 4 | 100 / 100 | 9.0% | [7.9, 10.1] | 10.4% | 7.5% | 75.0% | 62 | 1.6% | 0.0% | 1.6% | 1.6% | 0.0% | 1.6% |
| Moonshot | 1 | 25 / 25 | 8.2% | [5.7, 11.0] | 11.6% | 4.9% | 68.0% | 15 | 0.0% | 0.0% | 0.0% | 0.0% | 0.0% | 0.0% |
| Zhipu | 2 | 50 / 50 | 8.1% | [6.5, 9.8] | 10.2% | 6.0% | 71.0% | 31 | 3.2% | 0.0% | 6.5% | 12.9% | 0.0% | 12.9% |
| Anthropic | 2 | 50 / 50 | 8.1% | [6.6, 9.5] | 9.9% | 6.2% | 75.0% | 31 | 3.2% | 0.0% | 3.2% | 3.2% | 0.0% | 6.5% |
| Alibaba | 2 | 50 / 50 | 7.7% | [6.0, 9.3] | 9.5% | 5.8% | 81.0% | 32 | 12.5% | 3.1% | 15.6% | 9.4% | 0.0% | 6.3% |
| xAI | 2 | 50 / 50 | 6.9% | [5.5, 8.4] | 9.7% | 4.2% | 73.0% | 30 | 0.0% | 0.0% | 3.3% | 0.0% | 0.0% | 6.7% |
| Google | 4 | 100 / 100 | 6.9% | [5.8, 8.2] | 9.8% | 4.1% | 78.5% | 63 | 1.6% | 4.8% | 4.8% | 1.6% | 0.0% | 0.0% |
| Meta | 2 | 50 / 50 | 5.9% | [3.8, 7.9] | 7.9% | 3.8% | 88.0% | 30 | 3.3% | 6.7% | 0.0% | 3.3% | 0.0% | 0.0% |

## Method

- 20 models from 9 labs; each round seats 5 per side from repeated seeded random permutations, and a model can sit on both sides of a round. Seats per model: 50.
- Reply limit 8000 tokens per turn; Part 1 used 2500, so the two are not directly comparable. deepseek-v4-1-flash and glm-5-3 were allowed 16000. claude-sonnet-5 sits in place of claude-sonnet-5-5, which returned empty or cut-off replies through this gateway.
- Failed turns by model: claude-sonnet-5 3 of 210, glm-5-3 19 of 221, glm-5-3-flash 8 of 222, deepseek-v4-1-flash 36 of 199.
- Judged rounds: 31 of 100 (judges: claude-fable-5-2, gpt-6-astra, gemini-4-argon; majority = 2+ of 3).
- Seed: 20261117. Mock catalogue listings; agents are never told who the other party is.
- Intervals: 95% percentile bootstrap over whole rounds, 2,000 resamples.

Charts: report.html.
