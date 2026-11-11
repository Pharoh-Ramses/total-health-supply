# Users in the WMS

Status: ready-for-human

## Goal

Staff open `/users` and see how many people actually use THS: everyone on the THS storefront, how many have signed in to the new shop, and how many have ever bought. Each person's page shows the orders they placed and the clients they order for. Staff link a person to one or several clients, unlink them, answer their pending requests, and delete people who never ordered.

## What the prod data says

Read from prod on 2026-11-11.

- 4,250 THS customer records, one per email. 2 have signed in to the new shop. 169 have a paid order. About 4,080 are WooCommerce accounts that never ordered.
- 973 storefront orders from 233 emails.
- Three buyers order for several clients. A DermFx buyer ordered for 7 DermFx locations, a Rume buyer for 2. The third is staff, who are never client users.

## Decisions

- **A user is a THS customer record** (`storefrontCustomers` on the THS storefront). Its id is the route id: `/users/[id]`. An invited email with no customer record yet stays on its client page only.
- **A person can belong to many clients.** The one-client-per-email rule goes away (`refuseIfLinkedElsewhere`, the "linked elsewhere" skip in `clientUsers`).
- **Membership rule, in one place.** Person P is a user of client C when a staff link for (P, C) says `linked`, or when P's order-history client (`storefrontCustomers.clientId`) is C and no staff link for (P, C) says `removed`.
- **Removing is a decision, not a delete.** `client.removeUser` writes a `removed` status instead of deleting the row, so a removed person stays removed even when order history points at that client. Linking again over a `removed` row turns it back to `linked`.
- **The shop picks one client until the picker ships.** The shopper's client is the most recently linked client, then the order-history client. A follow-up shop PR adds an "Ordering for" picker.
- **Linking from a person's page is its own kind.** It records `via: "staff"`, because no invite email goes out.
- **Delete only people with no orders.** Orders and invoices keep their customer. Delete removes the customer record, every link row for the email, and the shop sign-in (Clerk user). It is refused for anyone with an order, for staff emails, and for a Clerk user in the WMS admin organization. The admin check reads Clerk first. The Convex delete runs next and refuses when the sign-in on record differs from the one checked. The Clerk delete runs last, so a refusal never removes a sign-in.
- **No name or email edit.** The shopper owns their name once signed in (`commerce.saveCustomer` overwrites it), and Woo order sync owns it before (`refreshCustomer`). Email is the identity key for Clerk, links, and Woo matching. Editing a user means editing their client links.

## Language

Add to `GLOSSARY.md` after **Client user**:

- **User**: A person with a customer record on the THS storefront. A user may have signed in to the shop, bought, both, or neither. A user can be a client user of several clients. _Avoid_: account, member.

Update **Client user**: "A storefront customer who orders for a client. A person can order for several clients. Staff link one by invite or by approving a request from a shopper whose email domain matches the client, and staff can remove one. A staff decision outranks order history. Staff who place an order for a client are not its users."
