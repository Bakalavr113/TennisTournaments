/**
 * One look for every email the club sends: the auth templates Supabase mails out and the
 * contact-form notification from the `contact-notify` function both render through here, so
 * the dark palette from `src/index.css` shows up the same way in each.
 *
 * Email clients are not browsers. Everything is tables, every style is inline, and the dark
 * colours are hard-coded rather than left to `prefers-color-scheme`, so the email looks the
 * same in Gmail, Apple Mail and Outlook instead of each one "helpfully" inverting it. The
 * `color-scheme` meta tells clients we already did the dark work.
 *
 * Kept free of imports so both Deno (edge function) and Node (template build script) can load it.
 */

export const palette = {
	page: '#0b111c',
	card: '#131b2a',
	cardEdge: '#263145',
	text: '#e7ecf0',
	muted: '#9099a5',
	primary: '#4eb068',
	primaryText: '#08130c',
	accent: '#d1d83b',
	link: '#7fd39a',
} as const

export const brand = {
	name: 'Transcarpatia Tennis',
	site: 'https://www.transcarpatia-tournaments.com',
	logo: 'https://www.transcarpatia-tournaments.com/logo.png',
} as const

const font =
	"'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif"

export const escapeHtml = (text: string) =>
	text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export type EmailButton = {
	label: string
	/** inserted as-is: pass an already-safe URL or a Supabase template variable */
	url: string
}

export type EmailContent = {
	/** the line inbox previews show next to the subject; never rendered in the body */
	preheader: string
	title: string
	/** paragraphs, or any HTML the caller already escaped */
	body: string[]
	button?: EmailButton
	/** what to show under the button, e.g. "the link is valid for an hour" */
	afterButton?: string[]
	/** one muted line at the very bottom explaining why the person got this */
	footer: string
}

const paragraph = (html: string, color: string = palette.text) =>
	`<p style="margin:0 0 16px;font-size:16px;line-height:1.6;color:${color};">${html}</p>`

const button = ({ label, url }: EmailButton) => `
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 24px;">
  <tr>
    <td align="center" bgcolor="${palette.primary}" style="border-radius:10px;">
      <a href="${url}" target="_blank" style="display:inline-block;padding:14px 28px;font-family:${font};font-size:16px;font-weight:600;line-height:1;color:${palette.primaryText};text-decoration:none;border-radius:10px;">${label}</a>
    </td>
  </tr>
</table>
<p style="margin:0 0 20px;font-size:13px;line-height:1.5;color:${palette.muted};">Якщо кнопка не працює, відкрийте це посилання:<br>
<a href="${url}" target="_blank" style="color:${palette.link};word-break:break-all;">${url}</a></p>`

export const renderEmail = (content: EmailContent) => `<!DOCTYPE html>
<html lang="uk" xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark">
<meta name="supported-color-schemes" content="dark">
<meta name="x-apple-disable-message-reformatting">
<title>${escapeHtml(content.title)}</title>
<style>
  :root { color-scheme: dark; supported-color-schemes: dark; }
  body { margin: 0; padding: 0; background: ${palette.page}; }
  a { color: ${palette.link}; }
  @media (max-width: 600px) {
    .shell { padding: 16px !important; }
    .card { padding: 28px 22px !important; }
  }
</style>
</head>
<body style="margin:0;padding:0;background:${palette.page};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${palette.page};font-size:1px;line-height:1px;">${escapeHtml(content.preheader)}&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${palette.page}" style="background:${palette.page};">
  <tr>
    <td align="center" class="shell" style="padding:40px 16px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:520px;">
        <tr>
          <td style="padding:0 4px 20px;">
            <table role="presentation" cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td style="padding-right:12px;vertical-align:middle;">
                  <a href="${brand.site}" target="_blank" style="text-decoration:none;"><img src="${brand.logo}" width="40" height="40" alt="" style="display:block;width:40px;height:40px;border-radius:10px;"></a>
                </td>
                <td style="vertical-align:middle;font-family:${font};font-size:17px;font-weight:700;letter-spacing:-0.01em;color:${palette.text};">
                  <a href="${brand.site}" target="_blank" style="color:${palette.text};text-decoration:none;">${brand.name}</a>
                </td>
              </tr>
            </table>
          </td>
        </tr>
        <tr>
          <td bgcolor="${palette.card}" class="card" style="background:${palette.card};border:1px solid ${palette.cardEdge};border-top:3px solid ${palette.accent};border-radius:16px;padding:36px 36px 20px;font-family:${font};">
            <h1 style="margin:0 0 20px;font-size:24px;line-height:1.3;font-weight:700;letter-spacing:-0.02em;color:${palette.text};">${content.title}</h1>
            ${content.body.map((p) => paragraph(p)).join('\n            ')}
            ${content.button ? button(content.button) : ''}
            ${(content.afterButton ?? []).map((p) => paragraph(p, palette.muted)).join('\n            ')}
          </td>
        </tr>
        <tr>
          <td style="padding:24px 4px 0;font-family:${font};font-size:12px;line-height:1.6;color:${palette.muted};">
            ${content.footer}<br>
            <a href="${brand.site}" target="_blank" style="color:${palette.muted};text-decoration:underline;">${brand.site.replace('https://', '')}</a>
          </td>
        </tr>
      </table>
    </td>
  </tr>
</table>
</body>
</html>
`
