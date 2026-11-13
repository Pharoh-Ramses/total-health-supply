# Root assessment before cross-judge

Both candidate files were read end to end. Both correctly keep intake separate from commerce and avoid claiming cloud persistence from local tests. Both require deployment and server credentials before live launch, which must not block source implementation now.

The HTTP candidate offers the cleaner long-term authenticated boundary and a staff recovery path using the existing WMS Clerk guard. Its current wording needs correction before implementation: Convex indexes are not uniqueness constraints; insert/dedupe must use an indexed lookup and OCC in one mutation. Notification scheduling must commit atomically with the new record, not occur after commit. A provider timeout is an uncertain outcome, not a confirmed rejection. Replays can encounter any notification state, so the receipt contract must not falsely limit them to pending/unconfigured.

The SDK candidate is viable when its capability check is the first backend operation. It gives clearer ambiguous-response semantics and notification crash behavior. It adds more notification state and hardcoded storage limits than the core acknowledgement needs, and leaves ordinary staff recovery dependent on operator access. The capability is also an RPC argument rather than a bearer header.

Provisional preference is the HTTP boundary plus the SDK candidate's atomic scheduling, same-key/body binding, deadline, and uncertainty semantics. Keep one common parser/normalizer, one internal persistence owner, and a simple recorded receipt independent of optional mail state. Staff recovery must be access-controlled by WMS server auth before using the server-only backend capability. No public PII query. Choose tunable operational limits without inventing a retention/compliance claim or asking for a new human checkpoint before code.

Do not implement until the independent judge has evaluated both candidates. The final synthesis must record the judge's scores and any disagreement, and must resolve the concrete correctness issues above.
