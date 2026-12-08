const {
  SlashCommandBuilder,
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  MessageFlags,
} = require('discord.js');

const FOOTER_IMAGE =
  'https://cdn.phototourl.com/member/2026-11-30-65e80b78-e000-4075-bf72-f82db7e8f81d.png';

// Roblox takes a 30% cut on marketplace / gamepass / developer product sales
const fmt = (n) => n.toLocaleString('en-US');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('tax')
    .setDescription('Roblox tax calculator (30% marketplace cut)')
    .addIntegerOption((opt) =>
      opt
        .setName('robux')
        .setDescription('Amount of Robux')
        .setMinValue(1)
        .setMaxValue(1000000000)
        .setRequired(true)
    ),

  async execute(interaction) {
    const amount = interaction.options.getInteger('robux', true);

    const youReceive = Math.floor((amount * 7) / 10); // selling at `amount`
    const taxTaken = amount - youReceive;
    const listPrice = Math.ceil((amount * 10) / 7); // price needed to receive `amount`
    const extra = listPrice - amount;

    const sep = () =>
      new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small);

    const container = new ContainerBuilder()
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent('# Roblox Tax Calculator')
      )
      .addSeparatorComponents(sep())
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          `**<:card:1579880948210737284> Amount: ${fmt(amount)} R$**\n` +
            `⭐️ After Tax: **${fmt(youReceive)} R$**\n` +
            `\<:tax:1579881397135609906> Roblox Tax: ${fmt(taxTaken)} R$ (30%)`
        )
      )
      .addSeparatorComponents(sep())
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          `**<:card:1579880948210737284> To get: ${fmt(amount)} R$**\n` +
            `⚠️ Required: **${fmt(listPrice)} R$**\n` +
            `\<:tax:1579881397135609906> Extra To Account for Tax: ${fmt(extra)} R$ extra`
        )
      )
      .addSeparatorComponents(sep())
      .addMediaGalleryComponents(
        new MediaGalleryBuilder().addItems(
          new MediaGalleryItemBuilder().setURL(FOOTER_IMAGE)
        )
      );

    return interaction.reply({
      components: [container],
      flags: MessageFlags.IsComponentsV2,
    });
  },
};