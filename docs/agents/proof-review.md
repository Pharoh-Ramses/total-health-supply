# Proof review

Review a proof packet before reading the diff. The packet has to show three things: the behavior is correct, it matches the intended rule, and checking it is easier than reading the pull request. Lauren Tan, who posts as @poteto, set those three tests on 12 Oct 2026, and the November 2026 keynote *All Code Is Slop (Except Mine)* describes review shrinking to artifacts a person can inspect: recordings, screenshots, diagrams, and formal checks. Verification is an approximation. It can be wrong.

Checkout, Rx approval, fulfillment stock, and staff authorization still need a person to accept the packet. Those changes do not auto-merge.

Sources: [12 Oct 2026](https://x.com/poteto/status/2109436202554372476), [keynote transcript](https://agents.conffab.com/aie-code-26/live/keynotes/sessions/1794420600.md).

## Tiers

| Tier | When | Where |
| --- | --- | --- |
| 1 | Payment, checkout, SKU class, Rx approval, fulfillment stock, staff authorization, or a public price gate | `docs/proof/<feature-slug>/<NN>-<slug>/`, committed with the change |
| 2 | Reversible copy, layout, or internal tooling | The same headings in the pull request body |

`.audit/` and `.scratch/` are scratch. They are not the packet.

## Packet

```
docs/proof/<feature-slug>/<NN>-<slug>/
  PROOF.md
  checks/     # raw command output
  media/      # only when a person sees a screen
```

`PROOF.md` uses these headings.

**Provenance.** Application commit (full SHA), branch, date (UTC), runtime, what was mocked, who ran it. The code under test is committed. A docs-only follow-up names the application SHA it covers, as `docs/marketing-evidence/M4/committed-head-review.md` does.

**Claims.** One to five sentences in glossary words, tied to the ADR or the issue.

**Behavior map.** When a rule changes, a small table of allowed and refused outcomes. For payment, that table is `METHOD_BY_CLASS` in `packages/backend/convex/lib/payment.ts` plus Rx approval for the ship-to state.

**Receipts.** Each claim, the exact command, the exit code, the file under `checks/` or `media/`, and the observed result. A screen capture shows the action and the state it produced, including the row, invoice, or charge count.

**Falsification.** The check fails when the guard is absent or the input is refused. A check that has only ever passed does not count. Fulfillment stock already has this shape: `python3 packages/backend/verification/prove_checker.py`, described in `.agents/skills/verify-fulfillment-stock/SKILL.md`.

**Open gates.** What this packet does not prove. Mark a check that could not be run `INCONCLUSIVE`. Leave it in the list.

## Ready for review

1. Every claim has a receipt on the application commit, with no later edits to that code.
2. A control has an allowed path and a refused path. The refusal is at the server: the route, the server action, or the Convex mutation.
3. One falsification shows the check can fail.
4. Each command in `PROOF.md` can be copied and run on that commit.
5. Unrun checks are listed under Open gates.

## Reviewer routine

1. Provenance matches the pull request’s application commit. A mismatch means asking for a rerun.
2. Read the claims and the behavior map against `GLOSSARY.md` and the ADRs. Decide whether a fully green packet would be the rule THS needs.
3. Confirm a refused path at the server boundary, and a falsification.
4. Open one raw file in `checks/` or `media/`. Confirm the side effect (storefront order, fulfillment order, invoice, charge count), not only the exit code.
5. Read Open gates. Rerun one command from the packet.
6. Accept, or send back with the missing receipt. Open the diff only for a reason below.

## When to open the diff

- The change edits a test expectation, a fixture, `schema.ts`, a verification checker, or a lint rule. Read those lines for a weakened invariant.
- The change touches card charging, invoice placement, stock reservation, or a staff authorization check. Read the guard at that boundary.
- The packet mocks the function it claims to prove. Mocks belong at an external edge (Square, Clerk, ShipStation).
- A receipt is missing, stale, or marked `INCONCLUSIVE` on a merge blocker.
- About once a week, read one merged diff and turn a repeated mistake into a type, a lint, or a check.

## Not proof

- A sentence that says the change was tested, with no command and no output.
- Typecheck, lint, or a successful build by themselves.
- A test summary with no commit, no command, and no failure case.
- A screenshot of a finished screen with no persona, no action, and no stored result.
- A hidden control in the browser, when the claim is that a direct request is refused.
- Output from `next dev` when the claim is about production HTML or caching.
- A score from a UX council. That review can follow a green packet when the question is copy or layout.

## Examples

### Provider-only lines pay by invoice when the ship-to state is approved

From ADR 0006. A cart whose strictest sellable class is `provider_only` pays by invoice (pay later, bank transfer) when the client has Rx approval for the ship-to state. Without that approval the plan removes those lines (`no_license`, `not_approved`, `expired`, `other_state`) and the remaining `otc` lines pay by card. `unclassified` is never sold. The Square route does not charge when the plan is not `card`. Placing the invoice creates the storefront order, the unpaid fulfillment order, and the issued invoice together.

```sh
bun run --cwd packages/backend vitest run --environment edge-runtime convex/lib/payment.test.ts convex/checkoutInvoice.test.ts
bun run --cwd apps/web vitest run test/payment-route.test.ts test/invoice-checkout.test.ts
```

This fails if a `provider_only` line is charged on a card, if a missing or out-of-state approval still returns `invoice`, or if the route test never shows a refused charge. Shop and WMS captures go in `media/` with the packet `docs/proof/payment-eligibility/03-rx-checkout-invoice/`. Test output does not stand in for those screens.

### A class with no payment method is never sold

`METHOD_BY_CLASS` maps `unclassified` to no method, `canListDistributionClass` keeps it off every channel, and `paymentPlan` removes it as `not_sold`. A later restricted class is the same rule: one empty row in that table, absent from the storefront, refused at checkout. The receipt is the payment test above. This fails if a class with no method returns `card` or `invoice`.

### Rx approval gates provider-only buying

Rx approval is a verified, current license for one state on an approved membership. Staff record it. A client user without it does not see a price or add a `provider_only` SKU, and a direct cart action refuses the line.

```sh
bun run --cwd packages/backend vitest run --environment edge-runtime convex/lib/payment.test.ts convex/members.test.ts
```

This fails if the price or an add-to-cart success appears for a signed-out or unapproved client. The receipt for HTML and JSON-LD is `next build` then `next start`. Stock changes keep using `.agents/skills/verify-fulfillment-stock/SKILL.md`, including the mutation proof.

## Adoption

This file is the standard. It does not block checkout work in progress. When that work is ready, add `docs/proof/payment-eligibility/03-rx-checkout-invoice/` from the commands above plus the shop and WMS captures. Use the same packet for a restricted class and for Rx price gating. When the same browser checks show up on a third change, extract them into a verification skill beside `verify-fulfillment-stock`. Until then, the packet is what a reviewer reruns.
