import type { StructureResolver } from "sanity/structure";
import { HomeIcon, PackageIcon, TagIcon, UsersIcon } from "@sanity/icons";

export const structure: StructureResolver = (S) =>
  S.list()
    .title("Content")
    .items([
      S.listItem()
        .title("Homepage")
        .icon(HomeIcon)
        .child(
          S.document().schemaType("homepage").documentId("homepage"),
        ),
      S.divider(),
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
