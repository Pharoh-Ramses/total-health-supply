import * as migration_20260624_000000_add_payload_user_invitation_fields from "./20260624_000000_add_payload_user_invitation_fields";
import * as migration_20260731_000000_square_order_persistence from "./20260731_000000_square_order_persistence";
import * as migration_20260806_000000_practice_solution_page_fields from "./20260806_000000_practice_solution_page_fields";
import * as migration_20260809_000000_homepage_seo_promos_nav from "./20260809_000000_homepage_seo_promos_nav";
import * as migration_20260811_000000_subscribe_and_save from "./20260811_000000_subscribe_and_save";
import * as migration_20260815_000000_shipstation_fulfillment from "./20260815_000000_shipstation_fulfillment";

export const migrations = [
  {
    up: migration_20260624_000000_add_payload_user_invitation_fields.up,
    down: migration_20260624_000000_add_payload_user_invitation_fields.down,
    name: "20260624_000000_add_payload_user_invitation_fields",
  },
  {
    up: migration_20260731_000000_square_order_persistence.up,
    down: migration_20260731_000000_square_order_persistence.down,
    name: "20260731_000000_square_order_persistence",
  },
  {
    up: migration_20260806_000000_practice_solution_page_fields.up,
    down: migration_20260806_000000_practice_solution_page_fields.down,
    name: "20260806_000000_practice_solution_page_fields",
  },
  {
    up: migration_20260809_000000_homepage_seo_promos_nav.up,
    down: migration_20260809_000000_homepage_seo_promos_nav.down,
    name: "20260809_000000_homepage_seo_promos_nav",
  },
  {
    up: migration_20260811_000000_subscribe_and_save.up,
    down: migration_20260811_000000_subscribe_and_save.down,
    name: "20260811_000000_subscribe_and_save",
  },
  {
    up: migration_20260815_000000_shipstation_fulfillment.up,
    down: migration_20260815_000000_shipstation_fulfillment.down,
    name: "20260815_000000_shipstation_fulfillment",
  },
];
