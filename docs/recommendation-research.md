# Recommendation research: evidence base

What is publicly known about TikTok-style recommendation, and how Algorithm Mirror uses it. Following the spec's evidence standards, every claim is filed under one of four categories, and these are never mixed:

1. **Platform documentation**: what TikTok itself says.
2. **Published research**: industry papers, independent audits, and public datasets.
3. **Algorithm Mirror design choices**: assumptions this project makes.
4. **Measured project results**: numbers this project measured, always on its own simulation.

Nothing here describes TikTok's production algorithm. Category 1 is TikTok's own self-description, which can't be verified from outside. Category 2 is evidence about behavior and published designs, with the limits each source states. Algorithm Mirror's models are informed by this evidence, and they are not TikTok's algorithm.

_Version 1, compiled 2026-12-30 (milestone M2.2). Quotes are verbatim from the pages listed in §7, read on that date. Items marked **(to verify)** come from secondary summaries and must be checked against the source before being cited elsewhere._

---

## 1. Platform documentation (TikTok's own statements)

### 1.1 Sources

| Key | Page | Date shown |
|---|---|---|
| **T-2020** | [How TikTok recommends videos #ForYou](https://newsroom.tiktok.com/en-us/how-tiktok-recommends-videos-for-you/) (Newsroom) | June 18, 2020 |
| **T-TC** | [Introduction to the TikTok recommendation system](https://www.tiktok.com/transparency/en/recommendation-system/) (Transparency Center) | No date shown |
| **T-2022** | [Learn why a video is recommended For You](https://newsroom.tiktok.com/learn-why-a-video-is-recommended-for-you?lang=en) (Newsroom) | December 20, 2022 |
| **T-SUP** | [How TikTok recommends content](https://support.tiktok.com/en/using-tiktok/exploring-videos/how-tiktok-recommends-content) (Help Center; the spec's primary reference) | **Not readable**: it redirects to a page that rendered no article text for an automated reader. Check it manually in a browser. |

### 1.2 Pipeline structure

**T-TC** is the only page that describes stages: "the recommendation system, which is made up of different machine learning models, goes through a number of different steps":

| Step (T-TC wording) | What T-TC says |
|---|---|
| Selecting videos | "the system retrieves a large number of videos that have passed our initial content moderation processes" |
| Predicting | "Predictions estimate the likelihood you will interact with a given video" |
| Ranking | "The ranking process sorts videos by their prediction scores, from high to low" |
| Similarity check | "Content similarity measures how different consecutive videos in your For You feed are." Too-similar videos are replaced "to ensure a greater variety in the content you see." |
| Recommendation rules | Rules ensure the feed "include[s] content from creators in your region", and "content created by accounts aged under 16 is ineligible for recommendation." |

Prediction targets listed by T-TC: like, share, comment, marking "Not Interested", following the author, finishing, skipping, favoriting, spending a certain amount of time, and tapping the soundtrack. These are combined: "By combining prediction scores for each of these interactions, we can arrive at an overall score for each video." **No weights are published.**

T-2020 describes the same idea without stages: "ranking videos based on a combination of factors", ranked "to determine the likelihood of a user's interest".

### 1.3 Input signals

| Group | T-2020 | T-TC (described as "non-exhaustive") |
|---|---|---|
| User interactions | "the videos you like or share, accounts you follow, comments you post, and content you create"; also exploring hashtags, sounds and effects on Discover | "Videos you've recently interacted with, including those you watched, finished, liked, or skipped"; "Your follow relationships"; also "how others interact with content" |
| Video information | "captions, sounds, and hashtags" | Posting time, posting region, the author's language setting, soundtrack, "The length of the video", hashtags |
| Device and account | "language preference, country setting, and device type" | Region, device language, the device's operating system |

T-2022 adds searches, suggested accounts, and "popular content in your region".

### 1.4 Relative importance (only T-2020 states any)

- Device and account settings "receive lower weight in the recommendation system relative to other data points we measure."
- "A strong indicator of interest, such as whether a user finishes watching a longer video from beginning to end, would receive greater weight than a weak indicator, such as whether the video's viewer and creator are both in the same country."
- "neither follower count nor whether the account has had previous high-performing videos are direct factors in the recommendation system."

T-TC and T-2022 state no weights. T-TC's region rule suggests region matters more than T-2020's "weak indicator" example implies, or that it has changed since 2020.

### 1.5 Diversity and exploration

- T-2020: the system "works to intersperse diverse types of content along with those you already know you love"; the feed "generally won't show two videos in a row made with the same sound or by the same creator"; no "duplicated content, content you've already seen before, or any content that's considered spam"; it names the "filter bubble" risk of "an increasingly homogenous stream of videos."
- T-TC: "Enabling new content exploration by promoting a variety of content and topics"; aims "to reduce the chance of you viewing videos with repetitive themes."

### 1.6 Cold start and user controls

- **Cold start (T-2020).** New users may "select categories of interest"; otherwise "a generalized feed of popular videos"; "Your first set of likes, comments, and replays will initiate an early round of recommendations."
- **Controls.**
  - "Not Interested" (T-2020: it "contribute[s] to future recommendations"; T-TC: "we will limit how much of that content we recommend");
  - hiding a creator or sound (T-2020);
  - keyword filters and feed refresh (T-TC);
  - "Why this video" explanations (T-2022: it shows "reasons why a particular video was recommended to you").

### 1.7 How the pages differ

The pages span 2020 to the undated transparency page, and they don't fully agree:
- Only T-2020 gives any weighting.
- Only T-TC describes stages, multiple models, the under-16 rule and the region rule.
- The "filter bubble" term appears only in T-2020.

Treat each statement as true of its page's date, not as the current system.

---

## 2. Published research

### 2.1 Industry: ByteDance's Monolith

**"Monolith: Real Time Recommendation System With Collisionless Embedding Table"**, Liu et al. (11 authors, Bytedance Inc.), ORSUM workshop at ACM RecSys 2022 ([arXiv:2209.07663](https://arxiv.org/abs/2209.07663), CC BY 4.0).

- **Problem.** Static, batch-trained systems with dense parameter handling are "detrimental to model quality" for "dynamic and sparse features", and they separate training from serving.
- **Techniques:**
  - a collisionless embedding table using Cuckoo hashing, which "supports inserting new keys without colliding with existing ones";
  - expirable embeddings ("IDs are timed and set to expire after being inactive");
  - frequency filtering before inserting IDs;
  - online training, where workers consume "realtime data on-the-fly";
  - minute-level synchronization of sparse parameters from training to serving (dense parameters daily).
- **Evidence:**
  - Simulated online training on the public Criteo ads dataset, where more frequent sync raised average AUC (batch ≈ 79.42–79.44 vs online 79.66–79.80).
  - A live A/B test on an internal ads model (daily AUC improvements of 14.0–18.1%, Table 3).
  - Collision rates on MovieLens-25M (7.73% users, 2.86% movies) motivate the collisionless table.
- **Deployment, as the paper states it.** "Monolith has successfully landed in the BytePlus Recommend product." **TikTok is not named.** Citing Monolith as "TikTok's system" would be wrong. It is ByteDance research about a system used in BytePlus.
- **Code.** [github.com/bytedance/monolith](https://github.com/bytedance/monolith), Apache-2.0, TensorFlow-based, Linux-only. **Archived (read-only) on Oct 13, 2025.**
- **Relevance.** Architectural inspiration for Phase 7 (spec: "inspiration, not … a required infrastructure dependency"):
  - session-local online updates;
  - handling of new and expiring IDs;
  - the batch-versus-online comparison as an experiment design.

### 2.2 Independent studies of TikTok

| Study | Method and data | Main findings (verbatim) |
|---|---|---|
| **Boeker & Urman**, "An Empirical Investigation of Personalization Factors on TikTok", **WWW '22** ([arXiv:2201.12271](https://arxiv.org/abs/2201.12271), DOI 10.1145/3485447.3512102) | Sock-puppet bots (Selenium), June–Aug 2021, 39 scenarios, 30,436 posts | "the follow-feature has the strongest influence, followed by the like-feature and video view rate"; "all the tested factors influence the content recommended" |
| **Vombatkere et al.**, "TikTok and the Art of Personalization", **WWW '24** ([arXiv:2403.12410](https://arxiv.org/abs/2403.12410), DOI 10.1145/3589334.3645600) | **Data donation**: 347 users donated their data exports under GDPR access rights (9.2M views of 4.9M videos), plus 5 bots as a baseline; ethics board approval | "the algorithm exploits users' interests in between 30% and 50% of all recommended videos"; "liking and following are the primary drivers of personalization" |
| **Mosnar et al.**, "Revisiting Algorithmic Audits of TikTok: Poor Reproducibility and Short-term Validity of Findings", **SIGIR '25** ([arXiv:2504.18140](https://arxiv.org/abs/2504.18140), DOI 10.1145/3726302.3730293) | Re-ran the two studies above with bots, Jan–Feb 2025 | "the watch action provides the strongest personalisation impact"; "explicit actions may not be taken into consideration by the recommender in some audit scenarios"; "these one-shot audit findings often hold only in the short term"; "Just by choosing a different evaluation metric, we can observe completely different findings." |

**These findings conflict:** follow is strongest in 2021, while watch is strongest in 2025. The 2025 replication shows why: the platform changes over time, metric choice changes conclusions, and bot behavior differs from human behavior. **No single "weight" from these studies should be treated as TikTok's.**

How Vombatkere et al. define exploration and exploitation (relevant to the data-donation analyzer):
- **Exploit:** "a recommendation that is personalized based on the user's inferred interests or previous actions."
- **Labeling:** a video counts as exploit if its hashtags overlap with a recently liked video, or with a creator the user followed earlier. Otherwise it counts as exploration.
- **Topic proxy:** hashtags. Generic tags such as #fyp are removed (to verify).

Two methods from these studies that **Algorithm Mirror will not copy**:
- **Bots on TikTok.** All three studies automate accounts. TikTok's Terms of Service §3.4 prohibit automated extraction, and the 2025 study reports bots being "flagged … as suspicious." This project uses data people choose to donate, not bots.
- **Unofficial API wrappers.** Vombatkere et al. fetched video metadata with "an unofficial Python wrapper for the TikTok API." This project needs an official, terms-compliant way to get topics for donated histories, which is an open question (§6).

**Not yet verified:**
- Baumann et al., "Dynamics of algorithmic content amplification on TikTok", EPJ Data Science, 2026. The source returned HTTP 403. A search summary says it reports that more interest-aligned content goes with lower hashtag diversity. Don't cite it until it has been read.
- The fields of TikTok's data export as documented by Zannettou et al. (cited by Vombatkere et al. as "zannettou2023leveraging"; the year differs across citing papers).

### 2.3 Public datasets (Kuaishou, a short-video platform similar to TikTok)

| | **KuaiRand** ([repo](https://github.com/chongminggao/KuaiRand)) | **KuaiRec** ([repo](https://github.com/chongminggao/KuaiRec)) |
|---|---|---|
| Paper | Gao et al., CIKM '22, DOI 10.1145/3511808.3557624 | Gao et al., CIKM '22, DOI 10.1145/3511808.3557220 |
| License | CC-BY-SA-4.0 (README) | CC-BY-SA-4.0 (README) |
| What makes it special | Videos **randomly exposed** inside the normal feed ("each recommended video … has an equal probability of being replaced by a random video"; about 0.37% of interactions), which enables less biased evaluation | A **fully observed** matrix: "each user has viewed each video", 1,411 users × 3,327 videos, 99.6% dense |
| Signals | click, like, follow, comment, forward, hate, long view, profile enter, play time, duration, and others ("12 feedback signals") | play duration, video duration, watch ratio ("can be deemed as the label"); **"there is no 'like' signal"** in the interaction matrices |
| Size options | Pure: 27,285 users, 7,551 items, 1.4M interactions (184 MB of logs); 1K and 27K versions up to 46 GB | Small matrix 4.7M interactions; big matrix 12.5M interactions at 16.3% density |
| Period | April–May 2022 (file names) | July 2020 (example dates) |

**Why these matter.** T-TC's prediction targets (like, follow, comment, share, finish, skip, time spent, Not Interested) closely match KuaiRand's signals. That makes KuaiRand the most suitable public data for the spec's Phase 6–7 multi-task models, and KuaiRand-Pure fits a laptop. **The caveat:** it's Kuaishou data, not TikTok data. Models trained on it show TikTok-*style* behavior, not TikTok's.

Still to read: the KuaiRand and KuaiRec papers themselves (for collection methods) and their LICENSE files.

---

## 3. Algorithm Mirror design choices

The current system, set against the documentation above:

| Aspect | Algorithm Mirror today | Relation to the evidence |
|---|---|---|
| Signals | Explicit like (+2), skip (−0.5), not interested (−2) | Hand-picked assumptions (spec: "not TikTok's actual ranking weights"). TikTok documents finishing and time spent as strong signals (T-2020, T-TC); this app has no watch-time signal until Phase 3. |
| Pipeline | Eligibility (unseen) → one heuristic score → sort → first | One step out of TikTok's five-step description (§1.2), with no prediction, similarity check or rules. Phase 4 adds explicit stages. |
| Prediction | A tag-affinity sum: a heuristic score, **not a probability** | TikTok describes predicted interaction likelihoods that are combined. Phases 6–7 add learned predictions. |
| Diversity | None in serving; the Feed Audit measures narrowing afterwards | TikTok describes a similarity check and same-creator/same-sound spacing (§1.5). Phase 5 can test this. |
| Repeats | A post is never served twice | Consistent with T-2020 ("content you've already seen before" is not recommended). |
| Cold start | All scores are 0, so the lowest post ID comes first | TikTok describes interest selection or popular videos (T-2020). Phase 4 or 7 needs an explicit strategy (the spec requires one). |
| Topics | One hand-assigned tag list per post | TikTok uses captions, sounds and hashtags, at lower weight than interactions (T-2020). |
| Explanations | Exact tag contributions for the served post | TikTok offers "Why this video" reasons (T-2022). This app's explanation is exact only because the model is a transparent sum. |

---

## 4. Measured project results

Measured on Algorithm Mirror's own 16-post simulation. **These say nothing about TikTok.**

- **Narrowing false-positive rate:** random feeds are labeled "high" 8.4–11.3% of the time and at least "moderate" 28.4–32.6%, depending on length. The design target was about 10% and 30% (ARCHITECTURE §2.13).
- **Liking every served post:** narrowing percentile 95.8 / 98.4 / 99.9 at 5 / 8 / 12 posts, versus a random-feed median of about 10 effective topics at 5 posts (`test_audit.py`).

---

## 5. How the evidence maps to the roadmap

| Evidence | Used in |
|---|---|
| Finishing and time spent are documented strong signals (T-2020, T-TC); a skip is a predicted outcome (T-TC) | **Phase 3**: behavioral signals (watch time, completion, quick skip) |
| Five-step pipeline: retrieve → predict → rank → similarity check → rules (T-TC) | **Phase 4**: configurable pipeline stages, plus a "documented factors" strategy whose every step cites §1 |
| Similarity check, spacing rules, the filter-bubble statement; exploit/explore labeling (Vombatkere et al.) | **Phase 5**: diversity and exploration metrics; the data-donation analyzer |
| Multi-task interaction predictions combined into a score (T-TC); KuaiRand's matching signals | **Phases 6–7**: multi-task models trained on KuaiRand |
| Monolith's online training and ID expiry | **Phase 7**: session-local online updates; batch-versus-online experiment |
| Conflicting audit findings; metric sensitivity (Mosnar et al.) | **All evaluation**: report several metrics; never claim a single TikTok weight |

---

## 6. Open questions

1. **The Help Center page (T-SUP)**, the spec's primary reference, needs reading in a browser. Record its date and content here.
2. **TikTok's EU disclosures.** TikTok's Digital Services Act transparency material on its recommender's "main parameters", and its EU non-personalized feed, weren't found from the pages read. Find the official pages.
3. **Data export format.** The exact fields of TikTok's "Download your data" export (Zannettou et al., or a real export) are needed before designing the analyzer.
4. **Topics for donated histories.** Exports contain video identifiers, not topics. Which official, terms-compliant source can label them (manual labels, TikTok's Research API if eligible, or something else)?
5. **Unread sources.** The Baumann et al. 2026 paper (blocked), the KuaiRand and KuaiRec papers and their LICENSE files, and the remaining sections of the Monolith paper.
6. **Ethics.** Analyzing anyone else's donated data, for example in the Phase 9 study, requires institutional ethics (IRB) review first, as Vombatkere et al. obtained.

---

## 7. Reading log

Read 2026-12-30:
- **TikTok:** newsroom.tiktok.com (2020 and 2022 posts) and tiktok.com/transparency/en/recommendation-system/. The support.tiktok.com page was not readable.
- **ByteDance:** arxiv.org/abs/2209.07663 and arxiv.org/html/2209.07663v2 (sections after 3.2.2 were summarized, not read verbatim); github.com/bytedance/monolith and its LICENSE.
- **Datasets:** github.com/chongminggao/KuaiRand, github.com/chongminggao/KuaiRec, kuairec.com.
- **Audit studies:** arxiv.org/abs/ and arxiv.org/html/ versions of 2201.12271, 2403.12410 and 2504.18140. The ACM DL pages returned 403; venues and DOIs are as printed in the papers' headers.
- **Not read:** doaj.org (Baumann et al., 403).

Embed Player documentation and terms are covered separately in [`tiktok-embed.md`](tiktok-embed.md).
