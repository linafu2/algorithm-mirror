# Algorithm Mirror

## Project Vision

Algorithm Mirror is an interactive recommendation-system laboratory and AI literacy platform that makes the otherwise invisible mechanics of social media recommendation algorithms observable, understandable, and adjustable.

The central research question is:

**Do recommendation algorithms simply reflect who we are, or do they actively shape who we become?**

Users interact with a personalized short-form video feed while observing how their explicit and implicit behavioral signals influence user representations, recommendation predictions, ranking decisions, and future content exposure.

The platform should demonstrate that recommendation systems predict behavior rather than necessarily understand human intentions, and that the objectives chosen by platform designers influence what users encounter.

Algorithm Mirror is inspired by publicly documented recommendation systems, including TikTok's published recommendation factors and ByteDance's Monolith research. It must never claim to reproduce or expose TikTok's proprietary production algorithm.

Algorithm Mirror studies TikTok's recommendations only through TikTok's own published documentation, published research, public research datasets, and data that users choose to export and donate themselves; it does not use automated accounts, scraping, or unofficial APIs. Evidence is maintained in `docs/recommendation-research.md`.

## Project Goals

The final project should demonstrate excellence across three dimensions:

### Machine Learning Engineering

- Recommendation-system design and implementation.
- Explicit and implicit feedback modeling.
- Feature engineering and learned embeddings.
- Collaborative and content-based filtering.
- Multi-task neural prediction.
- Online personalization and feedback loops.
- Multi-objective ranking and reranking.
- Reproducible training and evaluation.
- Explainable AI and counterfactual analysis.
- Analysis of relevance, diversity, novelty, and exposure bias.

### Product-Focused Software Engineering

- Modular, maintainable full-stack architecture.
- Reliable API design and typed interfaces.
- Event-driven video playback telemetry.
- Persistent session and recommendation state.
- Reusable frontend components.
- Interactive visualizations.
- Automated unit, integration, and end-to-end testing.
- Accessible, responsive, intuitive user experience.
- Publicly deployable application.

### AI Literacy and Social Impact

- Translate complex recommendation-system behavior into accessible explanations.
- Demonstrate the difference between observed behavior and inferred preferences.
- Reveal feedback loops and the consequences of ranking objectives.
- Help users recognize uncertainty and limitations in AI explanations.
- Evaluate whether the application improves users' understanding.
- Use Claude as a grounded interpretation layer rather than an authoritative source of invented explanations.

## Current Implementation

The project currently uses:

- Next.js, React, TypeScript, and Tailwind CSS frontend.
- Python and FastAPI backend.
- Claude API through LangChain.
- Pydantic structured outputs.
- Pytest.
- Git feature-branch development.

Existing functionality includes:

- A simulated feed of curated mock posts.
- Explicit Like, Skip, and Not Interested interactions.
- A deterministic tag-based recommendation engine.
- A visible user affinity profile.
- Recommendation Trace showing candidate rankings and tag-level score contributions.
- Feed Audit with deterministic Shannon entropy-based metrics and Claude-generated interpretation.

Inspect the repository to verify the exact implementation status, including whether Interaction Impact has been completed. Do not assume every previously planned feature exists.

Preserve working functionality throughout development.

## Target User Experience

The final application should allow a user to:

1. Start an anonymous recommendation session.
2. Optionally complete a short AI literacy assessment.
3. Browse real short-form videos.
4. Like, skip, or mark content as uninteresting.
5. Observe playback and behavioral signals being collected.
6. Watch their simulated user representation evolve.
7. Inspect why a specific recommendation was served.
8. Understand how their latest action changed future recommendations.
9. Compare transparent and learned recommendation models.
10. Experiment with different ranking objectives.
11. Explore counterfactual recommendations.
12. Audit their overall feed and behavioral patterns.
13. Receive grounded, accessible Claude-generated explanations.
14. Complete a post-experience assessment and reflection.

The experience should feel like an interactive educational product, not merely a developer-facing analytics dashboard.

## Target Recommendation Architecture

Implement a modular multi-stage recommendation pipeline:

Content library
→ Eligibility filtering
→ Candidate retrieval
→ Behavioral prediction
→ Multi-objective ranking
→ Diversity-aware reranking
→ Recommendation delivery
→ Behavioral feedback
→ User representation update

Each stage should expose structured evidence that can be inspected by the explanation system.

The transparent baseline must remain available even after learned models are introduced.

## Development Roadmap

### Phase 1 — Recommendation Trace and Interaction Impact

Complete and validate the existing deterministic recommender.

- Centralize recommendation scoring so recommendation and explanation endpoints use the same implementation.
- Ensure a recommendation trace explains the post actually served, using its original state snapshot.
- Distinguish historical recommendation explanations from future ranking predictions.
- Implement before/after user profile changes following an interaction.
- Compare future candidate scores and ranking positions before and after the interaction.
- Use an identical candidate pool for controlled comparisons.
- Handle ties, negative scores, empty histories, and exhausted feeds.
- Add deterministic tests.

Acceptance criterion: users can observe the complete causal chain from an interaction to a profile update to a changed recommendation ranking.

### Phase 2 — Real Video Content

Replace mock-only posts with a curated short-video library.

- Investigate official TikTok Embed Player documentation and applicable terms.
- Implement a reusable TikTokPlayer React component.
- Store provider, video ID, source URL, creator, and relevant metadata.
- Preserve existing mock content as a fallback.
- Begin with three working video embeds before expanding to approximately 40 curated videos.
- Include overlapping topic categories to create meaningful recommendation relationships.
- Handle unavailable videos, playback errors, and responsive layouts.
- Do not download or rehost copyrighted creator content without permission.

Acceptance criterion: the application can serve and play real videos according to its own recommendation engine.

### Phase 3 — Behavioral Signals

Collect explicit and implicit feedback.

Track:

- Likes.
- Skips.
- Not Interested actions.
- Playback position.
- Active playback duration.
- Video duration.
- Watch ratio.
- Unique playback coverage where measurable.
- Completion.
- Replay behavior.
- Dwell time.

Distinguish playback position from actual active playback duration. Account for seeking, pausing, buffering, page visibility, and player limitations.

Validate iframe message origins and sources. Prevent stale player events from contaminating subsequent recommendations.

Expose measured signals in the interface.

Implement a centralized, configurable feedback-weighting function shared by the recommender, trace, and analytics wherever appropriate.

Treat all manually selected weights as experimental assumptions, not TikTok's actual ranking weights.

Acceptance criterion: real playback behavior can influence subsequent recommendations, and users can inspect how it does so.

### Phase 4 — Ranking Pipeline and Algorithm Controls

Refactor the recommendation engine into explicit stages.

- Eligibility filtering.
- Candidate retrieval.
- Scoring or behavioral prediction.
- Ranking.
- Reranking.
- Selection.

Implement configurable ranking objectives.

Initially use transparent heuristic scores. Do not present heuristic scores as calibrated probabilities.

Later, integrate learned predictions such as:

- Probability of liking.
- Probability of completion.
- Probability of skipping.
- Expected watch ratio.

Combine predictions through configurable ranking weights.

Provide interactive controls for personalization, engagement objectives, diversity, and novelty.

Allow users to preview ranking changes without modifying their actual interaction history.

Acceptance criterion: users can observe how changing the algorithm's objectives changes the feed even when their behavior remains constant.

### Phase 5 — Diversity, Exploration, and Counterfactuals

Implement:

- Topic repetition penalties.
- Creator diversity where metadata supports it.
- Novelty and exploration strategies.
- Diversity-aware reranking.
- Counterfactual interaction analysis.

Allow users to remove or modify a past interaction in a hypothetical session and compare the resulting recommendations against the actual session.

Counterfactual experiments must not silently mutate the original session.

Distinguish preference diversity from exposure diversity.

Improve Feed Audit metrics to include:

- Topic exposure distribution.
- Positive-affinity distribution.
- Topic coverage.
- Concentration.
- Repetition.
- Intra-list diversity.
- Sample-size limitations.

Avoid presenting concentration and normalized entropy as independent measurements when one is directly derived from the other.

Acceptance criterion: users can investigate how personalization, exploration, and ranking objectives influence content exposure.

### Phase 6 — ML Dataset and Evaluation Pipeline

Investigate suitable public recommendation datasets:

- KuaiRand.
- KuaiRec.
- MicroLens.
- MovieLens as a simpler fallback.

Prefer short-video datasets with timestamps and multiple behavioral feedback signals.

Review dataset documentation, licenses, available features, and practical resource requirements before choosing a dataset.

Build reproducible preprocessing and evaluation scripts.

Use chronological train, validation, and test splits where appropriate. Prevent future information leakage.

Implement baseline models:

- Popularity-based recommender.
- Transparent content-based recommender.
- Matrix factorization or collaborative filtering.

Evaluate using appropriate metrics:

- Recall@K.
- NDCG@K.
- Catalog coverage.
- Intra-list diversity.
- Novelty.
- Inference latency.

Document candidate sampling, relevance definitions, evaluation limitations, random seeds, and dataset characteristics.

Keep the offline training dataset separate from the curated video library unless an explicit compatible feature representation is implemented.

Acceptance criterion: recommendation models can be compared using reproducible experiments and meaningful held-out evaluation.

### Phase 7 — Learned Neural Recommender

Implement a small PyTorch recommendation model inspired by published industry research.

Investigate:

- User and item embeddings.
- Content and context features.
- Neural collaborative filtering or a two-tower architecture.
- Multi-task prediction heads.
- Session-based personalization.

Where supported by the selected dataset, predict multiple behavioral outcomes such as likes, completion, skips, and watch ratio.

Train and evaluate against the established baselines.

Measure predictive performance, ranking quality, calibration where appropriate, diversity, and latency.

Implement an explicit strategy for new users and unseen content.

Do not assume item-ID embeddings trained on one dataset can score unrelated TikTok videos.

If feasible, implement session-local online updates and measure how predictions change after feedback.

Use ByteDance Monolith as architectural inspiration, not as a required infrastructure dependency.

Acceptance criterion: the learned model is trained on suitable data, evaluated against baselines, and integrated into the application through a documented compatible serving strategy.

### Phase 8 — Neural Explainability

Extend Recommendation Trace beyond deterministic tag contributions.

Implement suitable model-specific explanation methods, beginning with feature or interaction-history ablation.

Expose:

- Model predictions.
- Ranking-objective contributions.
- Reranking adjustments.
- Relevant behavioral evidence.
- Counterfactual prediction changes.
- Explanation limitations.

Distinguish exact mathematical contributions from approximate neural attribution.

Do not assign human-readable meanings to arbitrary embedding dimensions without evidence.

Evaluate explanation fidelity and stability.

Claude may interpret structured evidence but must not invent model statistics, hidden motivations, or psychological diagnoses.

Acceptance criterion: explanations are grounded in actual model computations and clearly communicate their limitations.

### Phase 9 — AI Literacy and User Evaluation

Define learning outcomes around:

- Behavioral inference.
- Feedback loops.
- Ranking objectives.
- Exposure bias.
- Model uncertainty.
- Explanation limitations.

Implement short pre- and post-experience assessments.

Conduct initial usability testing with approximately 5–8 consenting participants if feasible.

Collect feedback about clarity, usability, and misconceptions.

Compare deterministic explanations with Claude-generated explanations if resources permit.

Measure comprehension and trust calibration.

Do not fabricate participant data or claim broad educational effectiveness from a small convenience sample.

Acceptance criterion: the project includes a usable educational experience and a documented evaluation methodology, with real findings if a study has been conducted.

### Phase 10 — Deployment and Documentation

Prepare a publicly usable application.

- Responsive frontend.
- Anonymous session persistence.
- Secure environment-variable handling.
- Appropriate privacy disclosures and session reset controls.
- Error handling and graceful degradation.
- Automated testing.
- Reproducible setup instructions.
- Deployment configuration.
- Architecture diagrams.
- ML experiment results.
- Explanation examples.
- Product demonstration video.
- Research limitations.
- Educational evaluation findings.

## Target Architecture

Use a modular monolithic backend rather than unnecessary microservices.

Organize functionality progressively into:

- API routes and request/response schemas.
- Content catalog.
- Recommendation engines.
- Behavioral feature processing.
- Ranking and reranking.
- Explainability.
- Analytics.
- Claude integration.
- Session persistence.
- Tests.

Organize the frontend into reusable components:

- VideoFeed.
- VideoPlayer.
- BehavioralSignals.
- UserModel.
- RecommendationTrace.
- InteractionImpact.
- CandidateRanking.
- AlgorithmControls.
- CounterfactualComparison.
- FeedAudit.
- LiteracyAssessment.

Introduce SQLite for initial persistence when needed. Consider PostgreSQL for deployment if appropriate.

Store recommendation events with their model version, ranking configuration, candidate scores, and relevant state snapshot.

Do not introduce infrastructure solely to make the architecture appear more sophisticated.

## Research and Evidence Standards

Maintain documentation distinguishing:

1. Publicly documented platform behavior.
2. Published recommendation-system research.
3. Algorithm Mirror's experimental design choices.
4. Empirically measured project results.

Primary references:

- TikTok recommendation documentation: https://support.tiktok.com/en/using-tiktok/exploring-videos/how-tiktok-recommends-content
- TikTok Embed Player: https://developers.tiktok.com/docs/en/embed-player
- ByteDance Monolith: https://github.com/bytedance/monolith
- Monolith research paper: https://arxiv.org/abs/2209.07663
- KuaiRand: https://github.com/chongminggao/KuaiRand
- KuaiRec: https://github.com/chongminggao/KuaiRec

Verify relevant documentation before implementing external integrations.

## Final Deliverables

1. A deployed, interactive recommendation-system simulator.
2. A transparent baseline and at least one evaluated learned recommendation model.
3. Real video content and measurable behavioral feedback.
4. Recommendation tracing and counterfactual explanations.
5. Adjustable ranking objectives and feed comparisons.
6. A reproducible ML training and evaluation pipeline.
7. Grounded Claude-generated feed interpretations.
8. An AI literacy assessment and documented user evaluation methodology.
9. Automated tests and maintainable software architecture.
10. A technical case study documenting design decisions, experiments, results, limitations, and social impact.

The final project should be presented as an interactive investigation of recommendation systems, explainability, and algorithmic literacy—not a TikTok clone.
