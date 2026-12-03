// Lemo CRM mailbox reader — paste this into script.google.com while signed in
// as the shared CRM mailbox (lemowellness@gmail.com).
//
// Every 5 minutes it sends any new messages to the CRM's mail-intake function,
// which logs mail to/from saved contacts onto their company. Mail from people who aren't
// saved is discarded; a teammate's "Fwd:" to this inbox is held in CRM -> Inbox -> Replies.

const ENDPOINT = 'https://lxmvtowhqzghmnkjtimo.supabase.co/functions/v1/mail-intake';
const SECRET = 'PASTE_YOUR_MAIL_WEBHOOK_SECRET_HERE';

// Drops the quoted history under a reply so only the new text is stored.
function newText_(body) {
  const lines = body.replace(/\r/g, '').split('\n');
  const out = [];
  for (const line of lines) {
    if (/^On .+ wrote:\s*$/.test(line) || /^-{2,}\s*Original Message/i.test(line) || /^From:\s/.test(line) || line.startsWith('>')) break;
    out.push(line);
  }
  return out.join('\n').trim().slice(0, 5000);
}

function syncToCrm() {
  const props = PropertiesService.getScriptProperties();
  // First run looks back 3 days; after that, only what's new since the last run.
  const last = Number(props.getProperty('lastSync')) || (Date.now() - 3 * 24 * 3600 * 1000);
  // Page through everything new (this inbox gets a copy of all company mail, so there can be a lot).
  const threads = [];
  for (let start = 0; start < 500; start += 100) {
    const page = GmailApp.search('in:anywhere -in:spam -in:trash after:' + Math.floor(last / 1000), start, 100);
    page.forEach(function (t) { threads.push(t); });
    if (page.length < 100) break;
  }

  const messages = [];
  let newest = last;
  threads.forEach(function (thread) {
    thread.getMessages().forEach(function (m) {
      const t = m.getDate().getTime();
      if (t <= last) return;
      newest = Math.max(newest, t);
      messages.push({
        message_id: m.getId(),
        from: m.getFrom(), to: m.getTo(), cc: m.getCc(),
        subject: m.getSubject(),
        date: m.getDate().toISOString(),
        body: newText_(m.getPlainBody()),
        // A forward keeps the original message in its body — send it whole so the CRM can read who it was from.
        forwarded: /^\s*(fwd?|fw):/i.test(m.getSubject()) ? m.getPlainBody().slice(0, 12000) : '',
      });
    });
  });
  if (!messages.length) { props.setProperty('lastSync', String(newest)); return; }

  // Send in batches of 50; only move lastSync forward once every batch has gone through.
  for (let i = 0; i < messages.length; i += 50) {
    const res = UrlFetchApp.fetch(ENDPOINT, {
      method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      headers: { 'X-Webhook-Secret': SECRET },
      // drop_unmatched: this inbox gets a copy of all company mail, so only mail with a saved contact is kept.
      payload: JSON.stringify({ messages: messages.slice(i, i + 50), drop_unmatched: true }),
    });
    if (res.getResponseCode() !== 200) {
      // Leave lastSync alone so the next run retries these messages.
      console.error('CRM sync failed: ' + res.getResponseCode() + ' ' + res.getContentText());
      return;
    }
  }
  props.setProperty('lastSync', String(newest));
}

// Run this once by hand to create the 5-minute schedule.
function installTrigger() {
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('syncToCrm').timeBased().everyMinutes(5).create();
}
