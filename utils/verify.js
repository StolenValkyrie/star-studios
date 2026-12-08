
const { ButtonBuilder, ButtonStyle } = require('discord.js');
const { CH, VERIFY_BANNER, VERIFIED_ROLE_ID } = require('./config');
const { EPH, box, section, msg, edit, btn, row, ts } = require('./components');
const {
  dockLookup,
  dockCreateSession,
  dockWaitForSession,
  robloxInfo,
} = require('./dock');

const verifying = new Set();

const verifyPanel = () => box({
  banner: 'https://cdn.phototourl.com/member/2026-11-30-5041692e-3846-4d9e-bfc7-74852fde702e.png',
  lines: [
    '# Verification\nWelcome to **Vision Designs**! Verify your Roblox account with Dock to unlock the server.',
    'Press the button below and follow the steps. It only takes a minute.\nUnable to verify? Go to https://discord.com/channels/1537352600700329994/1537368767703552010/1578174842786553867 and click on assistance.',
  ],
  rows: [
    row(btn('verify_start', 'Verify', ButtonStyle.Success)),
  ],
});

async function sendVerifyLog(client, user, member, rbx) {
  const dcLines =
    `### Discord\n` +
    `**Username:** ${user.username}\n` +
    `**Display name:** ${user.globalName || 'None'}${member?.nickname ? ` (server nick: ${member.nickname})` : ''}\n` +
    `**ID:** \`${user.id}\` • ${user}\n` +
    `**Account created:** ${ts(user.createdTimestamp)}\n` +
    `**Joined server:** ${member?.joinedTimestamp ? ts(member.joinedTimestamp) : 'Unknown'}`;

  const rbLines =
    `### Roblox\n` +
    `**Username:** ${rbx.name}\n` +
    `**Display name:** ${rbx.displayName}\n` +
    `**ID:** \`${rbx.id}\` • [Profile](https://www.roblox.com/users/${rbx.id}/profile)\n` +
    `**Account created:** ${rbx.created ? ts(rbx.created) : 'Unknown'}\n` +
    `**Banned:** ${rbx.banned ? 'Yes' : 'No'}` +
    (rbx.description ? `\n**Bio:** ${rbx.description.slice(0, 200)}` : '');

  const c = box({
    banner: VERIFY_BANNER,
    lines: ['## Member Verified'],
    sections: [
      section(dcLines, user.displayAvatarURL({ size: 256 })),
      section(rbLines, rbx.avatar),
    ],
  });

  const ch = await client.channels.fetch(CH.verifyLog);

  if (ch) {
    await ch.send(msg(c));
  }
}

async function handleVerify(i) {
  // Prevent multiple simultaneous verification attempts
  if (verifying.has(i.user.id)) {
    return i.reply(msg(
      box({
        lines: [
          'You already have a verification in progress. Finish it or wait for it to expire.',
        ],
      }),
      true
    ));
  }

  // Check whether the member already has the verified role
  if (
    VERIFIED_ROLE_ID &&
    i.member?.roles?.cache?.has(VERIFIED_ROLE_ID)
  ) {
    await i.deferReply({ flags: EPH });

    try {
      const robloxId = await dockLookup(i.user.id);

      if (!robloxId) {
        return i.editReply(edit(box({
          lines: [
            '## Already verified!',
            'You are already verified, but I could not retrieve your linked Roblox account.',
          ],
        })));
      }

      const rbx = await robloxInfo(robloxId);

      return i.editReply(edit(box({
        lines: [
          '## Already verified!',
          `You are already verified with **${rbx.displayName}** (@${rbx.name})!`,
        ],
      })));
    } catch (e) {
      console.error('Existing verification lookup failed:', e);

      return i.editReply(edit(box({
        lines: [
          '## Already verified!',
          'You already have the verified role, but your Roblox account could not be retrieved.',
        ],
      })));
    }
  }

  verifying.add(i.user.id);

  await i.deferReply({ flags: EPH });

  try {
    let robloxId = await dockLookup(i.user.id);

    if (!robloxId) {
      const session = await dockCreateSession(i.user.id);

      await i.editReply(edit(box({
        lines: [
          '## Verify your account\nPress the button below to link your Roblox account with Dock. This page updates automatically once you are done.',
        ],
        rows: [
          row(
            new ButtonBuilder()
              .setLabel('Verify with Dock')
              .setStyle(ButtonStyle.Link)
              .setURL(session.verifyUrl)
          ),
        ],
      })));

      const result = await dockWaitForSession(
        session.id,
        session.expiresAt
      );

      if (result.status !== 'completed' || !result.result?.robloxId) {
        return i.editReply(edit(box({
          lines: [
            `## Verification ${result.status === 'cancelled' ? 'cancelled' : 'expired'}\nPress **Verify** on the panel to try again.`,
          ],
        })));
      }

      robloxId = result.result.robloxId;
    }

    const rbx = await robloxInfo(robloxId);

    // Assign verified role
    if (VERIFIED_ROLE_ID) {
      await i.member.roles.add(VERIFIED_ROLE_ID).catch((e) => {
        console.error('Role add failed:', e.message);
      });
    }

    // Send verification log only for new verification
    await sendVerifyLog(
      i.client,
      i.user,
      i.member,
      rbx
    ).catch((e) => {
      console.error('Verify log failed:', e.message);
    });

    await i.editReply(edit(box({
      lines: [
        `## You're verified!\nLinked to Roblox account **${rbx.displayName}** (@${rbx.name}).`,
      ],
    })));

  } catch (e) {
    console.error('Verification error:', e);

    await i.editReply(edit(box({
      lines: [
        '## Verification error\nSomething went wrong talking to Dock. Please try again in a moment.',
      ],
    }))).catch(() => {});
  } finally {
    verifying.delete(i.user.id);
  }
}

module.exports = {
  verifyPanel,
  handleVerify,
};
