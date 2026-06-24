import * as migration_20260624_000000_add_payload_user_invitation_fields from "./20260624_000000_add_payload_user_invitation_fields";

export const migrations = [
  {
    up: migration_20260624_000000_add_payload_user_invitation_fields.up,
    down: migration_20260624_000000_add_payload_user_invitation_fields.down,
    name: "20260624_000000_add_payload_user_invitation_fields",
  },
];
