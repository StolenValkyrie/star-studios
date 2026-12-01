const { CH } = require('./config');
const { box, msg, ts } = require('./components');

// Mod-log: every command use
async function logCommand(client, user, name, channelId) {
  try {
    const ch = await client.channels.fetch(CH.modLog);
    await ch.send(msg(box({
      lines: [`**Command used:** \`${name}\`\n**By:** ${user} (\`${user.id}\`)\n**Channel:** <#${channelId}>\n**When:** ${ts(Date.now())}`],
      footer: false,
    })));
  } catch (e) { console.error('mod-log failed:', e.message); }
}

module.exports = { logCommand };