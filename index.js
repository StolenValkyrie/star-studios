const fs = require('fs');
const path = require('path');

const {
  Client,
  GatewayIntentBits,
  Partials,
  Collection,
  REST,
  Routes,
  Events,
} = require('discord.js');

const { PREFIX, TOKEN, GUILD_ID } = require('./utils/config');
const { box, msg } = require('./utils/components');
const { logCommand } = require('./utils/logger');
const { handleVerify } = require('./utils/verify');

const tickets = require('./utils/tickets');
const dashboard = require('./prefixCommands/dashboard');

// Member logger
const { registerMemberLogger } = require('./utils/memberLogger');

// Welcome message
const { handleMemberJoin } = require('./utils/welcome');

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
  ],
  partials: [Partials.Message, Partials.Channel],
});

// Register member logger
registerMemberLogger(client);

// Welcome new members
client.on('guildMemberAdd', (member) =>
  handleMemberJoin(member).catch((e) =>
    console.error('Welcome failed:', e)
  )
);

// Channel, message and role loggers
require('./utils/loggers')(client);

// Load command folders
const loadFolder = (folder) => {
  const dir = path.join(__dirname, folder);

  if (!fs.existsSync(dir)) return [];

  return fs.readdirSync(dir)
    .filter((f) => f.endsWith('.js'))
    .map((f) => require(path.join(dir, f)));
};

// Slash commands
client.commands = new Collection();

for (const cmd of loadFolder('commands')) {
  client.commands.set(cmd.data.name, cmd);
}

// Prefix commands
client.prefixCommands = new Collection();

for (const cmd of loadFolder('prefixCommands')) {
  client.prefixCommands.set(cmd.name, cmd);
}

// Deploy slash commands
async function deployCommands() {
  const rest = new REST().setToken(TOKEN);

  const body = [...client.commands.values()].map((c) =>
    c.data.toJSON()
  );

  await rest.put(
    Routes.applicationGuildCommands(client.user.id, GUILD_ID),
    { body }
  );

  console.log('Registered ' + body.length + ' slash command(s).');
}

client.once(Events.ClientReady, async () => {
  console.log('Logged in as ' + client.user.tag);

  try {
    await deployCommands();
  } catch (e) {
    console.error('Slash registration failed:', e);
  }
});

// Button handlers
const buttons = {
  verify_start: handleVerify,

  ticket_open: tickets.openTicket,
  ticket_claim: (i) => tickets.claimTicket(i, true),
  ticket_unclaim: (i) => tickets.claimTicket(i, false),
  ticket_rename: tickets.showRenameModal,
  ticket_close: tickets.closeTicket,

  dashboard_tos: dashboard.handleTerms,
};

// Modal handlers
const modals = {
  ticket_rename_modal: tickets.renameTicket,
};

// Interactions
client.on('interactionCreate', async (i) => {
  try {
    // Slash commands
    if (i.isChatInputCommand()) {
      const cmd = client.commands.get(i.commandName);

      if (!cmd) return;

      logCommand(client, i.user, '/' + i.commandName, i.channelId);

      return await cmd.execute(i);
    }

    // Dashboard dropdown
    if (
      i.isStringSelectMenu() &&
      i.customId === 'dashboard_options'
    ) {
      return await dashboard.handleSelect(i);
    }

    // TOS page buttons (customId looks like "tos_page:1")
    if (i.isButton() && i.customId.startsWith('tos_page:')) {
      return await dashboard.handleTermsPage(i);
    }

    // Buttons
    if (i.isButton() && buttons[i.customId]) {
      return await buttons[i.customId](i);
    }

    // Modals
    if (i.isModalSubmit() && modals[i.customId]) {
      return await modals[i.customId](i);
    }

  } catch (e) {
    console.error('Interaction error:', e);

    const payload = msg(
      box({
        lines: ['Something went wrong running that. Please try again.'],
        footer: false,
      }),
      true
    );

    if (i.deferred || i.replied) {
      i.followUp(payload).catch(() => {});
    } else {
      i.reply(payload).catch(() => {});
    }
  }
});

// Prefix commands
client.on('messageCreate', async (m) => {
  if (
    m.author.bot ||
    !m.guild ||
    !m.content.startsWith(PREFIX)
  ) {
    return;
  }

  const name = m.content
    .slice(PREFIX.length)
    .trim()
    .split(/\s+/)[0]
    .toLowerCase();

  const cmd = client.prefixCommands.get(name);

  if (!cmd) return;

  if (
    cmd.permissions &&
    !m.member.permissions.has(cmd.permissions)
  ) {
    return m.reply(
      msg(box({
        lines: ['You need Administrator to use this.'],
      }))
    );
  }

  logCommand(
    client,
    m.author,
    PREFIX + name,
    m.channelId
  );

  try {
    await cmd.execute(m);
  } catch (e) {
    console.error('Prefix command failed:', e);

    m.reply(
      msg(box({
        lines: [
          'Could not run that command. Check my permissions in that channel.',
        ],
      }))
    ).catch(() => {});
  }
});

process.on('unhandledRejection', (e) =>
  console.error('Unhandled rejection:', e)
);

client.on('error', console.error);
client.on('warn', console.warn);

client.login(TOKEN).catch((e) => console.error('LOGIN FAILED:', e));