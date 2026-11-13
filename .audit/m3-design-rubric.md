# M3 candidate rubric

Score each dimension 0, 1, or 2 against the candidate's actual contract and inspected source. Reject a candidate that writes customer PII through an unauthenticated public path or reports success before persistence.

1. Privacy and abuse. Authenticated server intake, no public lead list, bounded input and storage, server-only credentials, and practical origin/rate controls.
2. Retry safety. Atomic deduplication, same-key/different-payload conflict, concurrent request behavior, lost-response recovery, and stable client request identity.
3. Recoverability and truthful status. Staff can privately recover stored requests; failures distinguish persistence from email provider acceptance; no fictitious delivered state or unbounded email wait before acknowledgement.
4. Integration and verification. Fits the current Next/Convex repo, derives types from an authoritative contract, explains local testing/codegen and undeployed dependencies, and can be proven without shared cloud writes or customer email.
5. Simplicity. One intake path, small public interface, few ownership boundaries, no broad authentication rewrite or speculative delivery framework.

Tie-breaker: fewer independently synchronized invariants and smaller caller surface. Graft only concrete improvements that preserve one coherent design.
