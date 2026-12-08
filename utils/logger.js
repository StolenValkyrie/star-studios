const { CH } = require('./config');
const { box, msg, ts } = require('./components');

// Mod-log: every command use
async function logCommand(client, user, name, channelId) {
  const logId = CH.modLog;
  try {
    if (!logId) throw new Error('CH.modLog is undefined, check the key name in config.js');

    const ch = await client.channels.fetch(logId);
    if (!ch?.isTextBased()) throw new Error('mod-log channel is not a text channel');

    await ch.send(msg(box({
      lines: [`**Command used:** \`${name}\`\n**By:** ${user} (\`${user.id}\`)\n**Channel:** <#${channelId}>\n**When:** ${ts(Date.now())}`],
      footer: false,
    })));
  } catch (e) {
    console.error(`mod-log failed (channel ${logId}, code ${e.code}):`, e.message);
  }
}

module.exports = { logCommand };