import { HideAuthOnCreate as HideAuthOnCreate_d52bd5049121043700a6e07f2f388712 } from 'payload-invitations/client'
import { S3ClientUploadHandler as S3ClientUploadHandler_f97aa6c64367fa259c5bc0567239ef24 } from '@payloadcms/storage-s3/client'
import { InvitationPage as InvitationPage_8328cae158c5c8423cb9800a9613a7db } from 'payload-invitations/rsc'
import { CollectionCards as CollectionCards_f9c02e79a4aed9a3924487c0cd4cafb1 } from '@payloadcms/next/rsc'

/** @type import('payload').ImportMap */
export const importMap = {
  "payload-invitations/client#HideAuthOnCreate": HideAuthOnCreate_d52bd5049121043700a6e07f2f388712,
  "@payloadcms/storage-s3/client#S3ClientUploadHandler": S3ClientUploadHandler_f97aa6c64367fa259c5bc0567239ef24,
  "payload-invitations/rsc#InvitationPage": InvitationPage_8328cae158c5c8423cb9800a9613a7db,
  "@payloadcms/next/rsc#CollectionCards": CollectionCards_f9c02e79a4aed9a3924487c0cd4cafb1
}
