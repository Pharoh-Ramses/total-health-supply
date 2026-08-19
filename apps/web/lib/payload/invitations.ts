import { invitationsPlugin } from "payload-invitations";

import { getPayloadEmailFrom } from "./email";

export function getInvitationsPlugin() {
  const { address, name } = getPayloadEmailFrom();

  return invitationsPlugin({
    emailSender: {
      email: address,
      name,
    },
    generateInvitationEmailSubject: () =>
      "You're invited to Total Health Supply CMS",
    generateInvitationEmailHTML: ({ invitationURL, user }) => `<!DOCTYPE html>
<html lang="en">
  <body style="margin:0;padding:0;background:#f5f7fa;font-family:Arial,sans-serif;color:#1f2937;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f5f7fa;padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#ffffff;border:1px solid #e5e7eb;border-radius:12px;padding:32px;">
            <tr>
              <td>
                <p style="margin:0 0 8px;font-size:12px;letter-spacing:0.08em;text-transform:uppercase;color:#64748b;">Total Health Supply</p>
                <h1 style="margin:0 0 16px;font-size:24px;line-height:1.2;color:#0f172a;">CMS invitation</h1>
                <p style="margin:0 0 16px;font-size:16px;line-height:1.6;">
                  You've been invited to access the Total Health Supply content management system as
                  <strong>${user.email}</strong>.
                </p>
                <p style="margin:0 0 24px;font-size:16px;line-height:1.6;">
                  Accept the invitation to choose your password and sign in to the admin panel.
                </p>
                <a href="${invitationURL}" style="display:inline-block;background:#2563eb;color:#ffffff;text-decoration:none;font-size:16px;font-weight:600;padding:12px 20px;border-radius:8px;">
                  Accept invitation
                </a>
                <p style="margin:24px 0 0;font-size:14px;line-height:1.6;color:#64748b;">
                  If the button doesn't work, copy and paste this link into your browser:<br />
                  <a href="${invitationURL}" style="color:#2563eb;word-break:break-all;">${invitationURL}</a>
                </p>
                <p style="margin:24px 0 0;font-size:14px;line-height:1.6;color:#64748b;">
                  If you did not expect this email, you can ignore it.
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`,
  });
}
