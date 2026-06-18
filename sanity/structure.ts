import type { StructureResolver } from "sanity/structure";
import { PackageIcon, TagIcon, UsersIcon } from "@sanity/icons";

export const structure: StructureResolver = (S) =>
  S.list()
    .title("Content")
    .items([
      S.listItem()
        .title("Products")
        .icon(PackageIcon)
        .child(
          S.documentTypeList("product")
            .title("Products")
            .defaultOrdering([{ field: "title", direction: "asc" }]),
        ),
      S.divider(),
      S.listItem()
        .title("Categories")
        .icon(TagIcon)
        .child(S.documentTypeList("productCategory").title("Categories")),
      S.listItem()
        .title("Brands")
        .icon(UsersIcon)
        .child(S.documentTypeList("brand").title("Brands")),
    ]);
