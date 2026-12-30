# Algorithm Mirror — Engineering Instructions

Read `docs/PROJECT_SPEC.md` before making substantial architectural or implementation changes.

## Development Workflow

- Inspect the existing repository before writing code.
- Determine what is already implemented, partially implemented, or missing.
- Preserve working functionality.
- Implement one milestone at a time.
- Work on an appropriate feature branch.
- Do not merge into main or push remote changes without approval.
- Avoid destructive Git commands.
- Do not rewrite unrelated functionality.
- Prefer incremental, testable changes.
- Update documentation when architectural decisions change.

## Before Implementation

For each milestone:

1. Inspect relevant source files and tests.
2. Identify existing architecture and dependencies.
3. Explain the proposed implementation.
4. Identify files that will be created or modified.
5. Identify technical risks and assumptions.
6. Define acceptance criteria.

Proceed with implementation within the approved milestone scope.

## Code Quality

- Prefer readable, maintainable code over unnecessary abstraction.
- Use typed Python and TypeScript interfaces where appropriate.
- Centralize recommendation and scoring logic.
- Avoid duplicating business logic between endpoints.
- Separate recommendation logic, analytics, explanation generation, API handling, and presentation.
- Validate external inputs and handle edge cases.
- Protect API keys and secrets.
- Never commit environment files or virtual environments.
- Introduce dependencies only when justified.
- Preserve compatibility with existing functionality.

## Machine Learning Standards

- Establish baselines before introducing complex models.
- Use reproducible training and evaluation procedures.
- Prevent data leakage.
- Document model assumptions and limitations.
- Distinguish heuristic scores from learned probabilities.
- Distinguish exact explanations from approximate attribution.
- Never fabricate experimental results.
- Never present synthetic demonstration values as measured performance.

## AI Explanation Standards

Claude is an interpretation layer, not the recommendation engine or analytics calculator.

All quantitative explanations must originate from actual application state, model predictions, or deterministic calculations.

Never imply that Algorithm Mirror reveals TikTok's proprietary algorithm or knows a user's true personality, beliefs, or intentions.

## Product Standards

- Prioritize user comprehension and intuitive interaction.
- Make feedback loops visually observable.
- Provide accessible explanations before technical detail.
- Use progressive disclosure for advanced analytics.
- Preserve a coherent visual design.
- Support responsive layouts and accessible controls.
- Handle loading, empty, and error states.

## Testing

Add or update tests for each feature.

Run relevant backend and frontend tests before declaring a milestone complete.

Verify integration behavior, not only isolated functions.

If tests cannot be executed, explain why. Never claim tests passed without running them.

## Completion Report

At the end of each milestone, report:

- What was implemented.
- Files changed.
- Architectural decisions.
- Technical challenges and their solutions.
- Tests executed and results.
- Manual verification steps.
- Known limitations.
- Recommended next milestone.
- Suggested Git commit message.

Update `docs/ROADMAP.md` to reflect verified progress.

The goal is not simply to generate a working application. The goal is to produce a technically defensible, understandable, reproducible engineering project that its owner can explain and maintain.
