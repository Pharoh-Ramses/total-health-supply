import { pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { membershipStatusEnum } from "./enums";

export const customers = pgTable("customers", {
  id: uuid("id").defaultRandom().primaryKey(),
  clerkUserId: text("clerk_user_id").notNull().unique(),
  stripeCustomerId: text("stripe_customer_id").unique(),
  email: text("email").notNull(),
  membershipTier: text("membership_tier"),
  membershipStatus: membershipStatusEnum("membership_status")
    .notNull()
    .default("inactive"),
  stripeSubscriptionId: text("stripe_subscription_id"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});