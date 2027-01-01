// EMPIRE X - Discord bot: creates license keys and users for the auth server.
import 'dotenv/config';
import {
    Client, GatewayIntentBits, SlashCommandBuilder, EmbedBuilder, MessageFlags,
    ActionRowBuilder, ButtonBuilder, ButtonStyle,
    ModalBuilder, TextInputBuilder, TextInputStyle
} from 'discord.js';
import { randomInt } from 'node:crypto';

const TOKEN = process.env.DISCORD_TOKEN;
const BOT_SECRET = process.env.BOT_SECRET || '';
const API_URL = (process.env.API_BASE_URL || 'http://127.0.0.1:5000/api/bot').replace(/\/+$/, '');
const APP_NAME = process.env.APP_NAME || 'EMPIRE X';

// RR EMPIRE CLAN server and its "Owner$hip" role. Only members with this role can use the bot.
const GUILD_ID = process.env.GUILD_ID || '1550002036068843531';
const OWNER_ROLE_ID = process.env.OWNER_ROLE_ID || '1585097486664605728';

const RED = 0xDC2626;
const DARK_RED = 0x7F1D1D;
const LIFETIME = 99999;

let app = null;

// ---------- Auth server ----------
async function api(path, method = 'GET', body) {
    try {
        const res = await fetch(API_URL + path, {
            method,
            headers: { 'x-bot-secret': BOT_SECRET, 'Content-Type': 'application/json' },
            body: body ? JSON.stringify(body) : undefined,
            signal: AbortSignal.timeout(10_000)
        });
        return { ok: res.ok, status: res.status, data: await res.json().catch(() => null) };
    } catch (err) {
        console.error(`[API] ${method} ${path}: ${err.message}`);
        return { ok: false, status: 0, data: null };
    }
}

async function getApp() {
    if (app) return app;
    const res = await api('/apps');
    app = res.data?.apps?.find(a => a.name.toLowerCase() === APP_NAME.toLowerCase()) ?? null;
    return app;
}

// ---------- Helpers ----------
const embed = (title, color = RED) => new EmbedBuilder().setTitle(title).setColor(color)
    .setFooter({ text: 'EMPIRE X • Auth System' }).setTimestamp();
const fail = text => ({ embeds: [embed('❌ Something went wrong', DARK_RED).setDescription(text)] });
const daysText = d => (d >= LIFETIME ? '♾️ Lifetime' : `${d} day${d === 1 ? '' : 's'}`);

function randomPassword(length = 12) {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
    return Array.from({ length }, () => chars[randomInt(chars.length)]).join('');
}

function isOwner(interaction) {
    if (interaction.guildId !== GUILD_ID) return false;
    const roles = interaction.member?.roles;
    const ids = Array.isArray(roles) ? roles : [...(roles?.cache?.keys() ?? [])];
    return ids.includes(OWNER_ROLE_ID);
}

function parseNumber(text, fallback, min, max) {
    const value = String(text ?? '').trim();
    if (!value) return fallback;
    if (!/^\d+$/.test(value)) return null;
    const n = Number(value);
    return n >= min && n <= max ? n : null;
}

// ---------- Actions ----------
async function createKeys(user, days, count, member) {
    const target = await getApp();
    if (!target) return fail('The auth server is not reachable. Try again in a minute.');
    const owner = member ?? user;
    const res = await api('/keys/generate', 'POST', {
        appId: target.id, count, durationDays: days, ownerDiscordId: owner.id, ownerDiscordName: owner.tag
    });
    if (!res.ok || !res.data?.keys) return fail('The key could not be created.');

    const keys = '```\n' + res.data.keys.map(k => k.key).join('\n') + '\n```';
    const result = embed(count === 1 ? '🔑 Key created' : `🔑 ${count} keys created`)
        .setDescription(keys)
        .addFields(
            { name: '⏳ Duration', value: daysText(days), inline: true },
            { name: '👑 Created by', value: `<@${user.id}>`, inline: true }
        );
    if (member) {
        const sent = await member.send({
            embeds: [embed('🎁 Your EMPIRE X key').setDescription(keys)
                .addFields({ name: '⏳ Duration', value: daysText(days) })]
        }).then(() => true, () => false);
        result.addFields({ name: '📩 Sent to', value: sent ? `<@${member.id}>` : `<@${member.id}> has DMs closed` });
    }
    return { embeds: [result] };
}

async function createUser(user, username, password, days) {
    const target = await getApp();
    if (!target) return fail('The auth server is not reachable. Try again in a minute.');
    const pass = password || randomPassword();
    const res = await api('/users/create', 'POST', {
        appId: target.id, username, password: pass, durationDays: days, createdBy: user.tag
    });
    if (!res.ok) return fail(res.data?.message ?? 'The user could not be created.');
    return {
        embeds: [embed('👤 User created').addFields(
            { name: 'Username', value: '```\n' + username + '\n```', inline: true },
            { name: 'Password', value: '```\n' + pass.replace(/`/g, 'ˋ') + '\n```', inline: true },
            { name: '⏳ Duration', value: daysText(days) },
            { name: '👑 Created by', value: `<@${user.id}>` }
        )]
    };
}

async function stats() {
    const res = await api('/stats');
    if (!res.data?.stats) return fail('The auth server is not reachable. Try again in a minute.');
    const s = res.data.stats;
    return {
        embeds: [embed('📊 EMPIRE X statistics').addFields(
            { name: '🔑 Keys', value: `**${s.total}**`, inline: true },
            { name: '👥 Users', value: `**${s.users}**`, inline: true }
        )]
    };
}

// ---------- Panel ----------
const panel = () => ({
    embeds: [embed('👑 EMPIRE X — Control Panel').setDescription(
        'Create keys and users for **EMPIRE X**.\n\n' +
        '🔑 **Create Key** — one or more license keys\n' +
        '👤 **Create User** — a username and password\n' +
        '📊 **Stats** — totals\n\n' +
        `🔒 Only <@&${OWNER_ROLE_ID}> can use these buttons.`)],
    components: [new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId('key').setLabel('Create Key').setEmoji('🔑').setStyle(ButtonStyle.Danger),
        new ButtonBuilder().setCustomId('user').setLabel('Create User').setEmoji('👤').setStyle(ButtonStyle.Danger),
        new ButtonBuilder().setCustomId('stats').setLabel('Stats').setEmoji('📊').setStyle(ButtonStyle.Secondary)
    )],
    allowedMentions: { parse: [] }
});

const input = (id, label, placeholder, required, max) => new ActionRowBuilder().addComponents(
    new TextInputBuilder().setCustomId(id).setLabel(label).setPlaceholder(placeholder)
        .setRequired(required).setMaxLength(max).setStyle(TextInputStyle.Short));

const keyModal = () => new ModalBuilder().setCustomId('key').setTitle('🔑 Create Key').addComponents(
    input('days', 'Days (99999 = Lifetime)', '30', false, 5),
    input('count', 'How many keys (1 - 25)', '1', false, 2));

const userModal = () => new ModalBuilder().setCustomId('user').setTitle('👤 Create User').addComponents(
    input('username', 'Username', 'empire01', true, 32),
    input('password', 'Password (empty = random)', 'Leave empty for a random one', false, 64),
    input('days', 'Days (99999 = Lifetime)', '30', false, 5));

// ---------- Slash commands ----------
const keyOption = o => o.setName('key').setDescription('License key').setRequired(true).setMaxLength(100);
const daysOption = o => o.setName('days').setDescription('Days (99999 = Lifetime)').setMinValue(1).setMaxValue(LIFETIME);

export const commands = [
    new SlashCommandBuilder().setName('panel').setDescription('👑 Post the EMPIRE X control panel in this channel'),
    new SlashCommandBuilder().setName('genkey').setDescription('🔑 Create license keys')
        .addIntegerOption(daysOption)
        .addIntegerOption(o => o.setName('count').setDescription('How many (1 - 25)').setMinValue(1).setMaxValue(25))
        .addUserOption(o => o.setName('member').setDescription('Send the key to this member by DM')),
    new SlashCommandBuilder().setName('createuser').setDescription('👤 Create a user')
        .addStringOption(o => o.setName('username').setDescription('Username').setRequired(true).setMinLength(3).setMaxLength(32))
        .addStringOption(o => o.setName('password').setDescription('Empty = random').setMinLength(6).setMaxLength(64))
        .addIntegerOption(daysOption),
    new SlashCommandBuilder().setName('checkkey').setDescription('🔍 Show a key').addStringOption(keyOption),
    new SlashCommandBuilder().setName('resethwid').setDescription('🔄 Reset the HWID of a key').addStringOption(keyOption),
    new SlashCommandBuilder().setName('extendkey').setDescription('⏳ Add days to a key').addStringOption(keyOption)
        .addIntegerOption(o => daysOption(o).setRequired(true)),
    new SlashCommandBuilder().setName('delkey').setDescription('🗑️ Delete a key').addStringOption(keyOption),
    new SlashCommandBuilder().setName('stats').setDescription('📊 Show totals')
].map(c => c.toJSON());

async function runCommand(i) {
    const o = i.options;
    const key = o.getString('key')?.trim();
    const path = key && `/keys/${encodeURIComponent(key)}`;
    switch (i.commandName) {
        case 'genkey': return createKeys(i.user, o.getInteger('days') ?? 30, o.getInteger('count') ?? 1, o.getUser('member'));
        case 'createuser': return submitUser(i.user, o.getString('username'), o.getString('password'), o.getInteger('days') ?? 30);
        case 'stats': return stats();
    }
    const found = await api(path);
    if (!found.data?.key) return fail('This key does not exist.');
    const k = found.data.key;
    switch (i.commandName) {
        case 'checkkey': return {
            embeds: [embed('🔍 Key').setDescription('```\n' + k.key + '\n```').addFields(
                { name: 'Status', value: k.status.toUpperCase(), inline: true },
                { name: '⏳ Duration', value: daysText(k.durationDays), inline: true })]
        };
        case 'resethwid': return (await api(`${path}/reset-hwid`, 'POST')).ok
            ? { embeds: [embed('🔄 HWID reset').setDescription('The key can now be used on a new device.')] } : fail('The HWID could not be reset.');
        case 'extendkey': {
            const res = await api(`${path}/extend`, 'POST', { extraDays: o.getInteger('days') });
            return res.ok ? { embeds: [embed('⏳ Key extended').setDescription(`New duration: **${daysText(res.data.durationDays)}**`)] } : fail('The key could not be extended.');
        }
        case 'delkey': return (await api(path, 'DELETE')).ok
            ? { embeds: [embed('🗑️ Key deleted').setDescription('```\n' + k.key + '\n```')] } : fail('The key could not be deleted.');
    }
}

function submitUser(user, rawName, rawPassword, days) {
    const username = rawName.trim();
    const password = (rawPassword ?? '').trim();
    if (!/^[A-Za-z0-9_.-]{3,32}$/.test(username)) return fail('The username needs 3 to 32 letters or numbers, with no spaces.');
    if (password && password.length < 6) return fail('The password needs at least 6 characters.');
    return createUser(user, username, password, days);
}

function runModal(i) {
    const days = parseNumber(i.fields.getTextInputValue('days'), 30, 1, LIFETIME);
    if (days === null) return fail('Days must be a number from 1 to 99999.');
    if (i.customId === 'user') {
        return submitUser(i.user, i.fields.getTextInputValue('username'), i.fields.getTextInputValue('password'), days);
    }
    const count = parseNumber(i.fields.getTextInputValue('count'), 1, 1, 25);
    if (count === null) return fail('The number of keys must be from 1 to 25.');
    return createKeys(i.user, days, count);
}

export async function onInteraction(i) {
    if (!i.isChatInputCommand() && !i.isButton() && !i.isModalSubmit()) return;
    try {
        if (!isOwner(i)) {
            await i.reply({
                embeds: [embed('🔒 Access denied', DARK_RED).setDescription(`Only <@&${OWNER_ROLE_ID}> can use this bot.`)],
                flags: MessageFlags.Ephemeral
            });
            return;
        }
        if (i.isButton() && i.customId === 'key') return await i.showModal(keyModal());
        if (i.isButton() && i.customId === 'user') return await i.showModal(userModal());
        if (i.isChatInputCommand() && i.commandName === 'panel') return await i.reply(panel());

        await i.deferReply({ flags: MessageFlags.Ephemeral });
        const message = i.isButton() ? await stats() : i.isModalSubmit() ? await runModal(i) : await runCommand(i);
        await i.editReply(message);
    } catch (err) {
        console.error('[Bot] Interaction failed:', err.message);
        if (i.deferred) await i.editReply(fail('Try again in a minute.')).catch(() => {});
    }
}

// ---------- Start ----------
if (TOKEN) {
    const client = new Client({ intents: [GatewayIntentBits.Guilds] });
    client.on('error', err => console.error('[Bot] Client error:', err.message));
    client.on('interactionCreate', onInteraction);
    client.once('clientReady', async () => {
        console.log(`[Bot] Online as ${client.user.tag}`);
        try {
            await client.application.commands.set(commands, GUILD_ID);
            console.log('[Bot] Commands registered');
        } catch (err) {
            console.error('[Bot] Commands not registered. Is the bot in the server?', err.message);
        }
    });
    client.login(TOKEN).catch(err => {
        console.error('[Bot] Login failed:', err.message);
        process.exit(1);
    });
} else {
    console.error('[Bot] DISCORD_TOKEN is missing.');
}
