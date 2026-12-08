const {
  SlashCommandBuilder,
  AttachmentBuilder,
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  MessageFlags,
} = require('discord.js');
const sharp = require('sharp'); // npm i sharp

// ---- CONFIG ----
const QA_ROLE_ID = '1579891946204176495'; // the @Quality Assurance role
const WATERMARK_TEXT = 'STAR STUDIOS'; // change to your watermark text
const WATERMARK_OPACITY = 0.35;
// ----------------

const escapeXml = (s) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

async function watermark(buffer) {
  const { width, height } = await sharp(buffer).metadata();
  const fontSize = Math.round(Math.min(width, height) / 3);

  const svg = `
    <svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
      <text x="50%" y="50%"
            text-anchor="middle" dominant-baseline="middle"
            font-family="Arial, Helvetica, sans-serif" font-weight="bold" font-style="italic"
            font-size="${fontSize}"
            fill="white" fill-opacity="${WATERMARK_OPACITY}"
            transform="rotate(-20 ${width / 2} ${height / 2})">${escapeXml(WATERMARK_TEXT)}</text>
    </svg>`;

  return sharp(buffer)
    .composite([{ input: Buffer.from(svg), top: 0, left: 0 }])
    .png()
    .toBuffer();
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('quality-assurance')
    .setDescription('Ping Quality Assurance with a watermarked asset')
    .addAttachmentOption((opt) =>
      opt
        .setName('asset')
        .setDescription('The asset to watermark')
        .setRequired(true)
    )
    .addStringOption((opt) =>
      opt
        .setName('note')
        .setDescription('Optional note for Quality Assurance')
        .setMaxLength(1000)
    ),

  async execute(interaction) {
    const asset = interaction.options.getAttachment('asset', true);
    const note = interaction.options.getString('note');

    if (!asset.contentType?.startsWith('image/')) {
      return interaction.reply({
        content: 'The asset must be an image.',
        flags: MessageFlags.Ephemeral,
      });
    }

    await interaction.deferReply();

    let output;
    try {
      const res = await fetch(asset.url);
      const input = Buffer.from(await res.arrayBuffer());
      output = await watermark(input);
    } catch (err) {
      console.error('quality-assurance watermark failed:', err);
      return interaction.editReply('Could not process that image.');
    }

    const file = new AttachmentBuilder(output, { name: 'quality-assurance.png' });

    // No accent colour set, so the container has no coloured bar
    const container = new ContainerBuilder()
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          `<@&${QA_ROLE_ID}>${note ? `\n${note}` : ''}`
        )
      )
      .addSeparatorComponents(
        new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small)
      )
      .addMediaGalleryComponents(
        new MediaGalleryBuilder().addItems(
          new MediaGalleryItemBuilder().setURL('attachment://quality-assurance.png')
        )
      );

    return interaction.editReply({
      components: [container],
      files: [file],
      flags: MessageFlags.IsComponentsV2,
      allowedMentions: { roles: [QA_ROLE_ID] },
    });
  },
};