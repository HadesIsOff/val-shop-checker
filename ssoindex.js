


import { Client, GatewayIntentBits, REST, Routes, SlashCommandBuilder, EmbedBuilder } from "discord.js";
import axios from "axios";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import dotenv from "dotenv";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DISCORD_TOKEN = process.env.DISCORD_TOKEN;
const CLIENT_ID = process.env.CLIENT_ID;
const GUILD_ID = process.env.GUILD_ID;

const USERS_DB_PATH = path.join(process.cwd(), "users.json");
const VALORANT_DATA_PATH = path.join(__dirname, "valorant-data.json");

let valorantData = null;
try {
  const rawData = fs.readFileSync(VALORANT_DATA_PATH, 'utf8');
  valorantData = JSON.parse(rawData);
  console.log('[DATA] Loaded Valorant game data successfully');
  console.log(`[DATA] - Characters: ${valorantData.Characters?.length || 0}`);
  console.log(`[DATA] - Maps: ${valorantData.Maps?.length || 0}`);
  console.log(`[DATA] - Skins: ${valorantData.Skins?.length || 0}`);
  console.log(`[DATA] - Skin Levels: ${valorantData.SkinLevels?.length || 0}`);
} catch (error) {
  console.error('[DATA] Failed to load Valorant game data:', error.message);
  valorantData = { Characters: [], Maps: [], Skins: [], SkinLevels: [], Equips: [] };
}

const createDataMaps = () => {
  const maps = {
    characters: new Map(),
    mapsByID: new Map(),
    skinsByID: new Map(),
    skinLevelsByID: new Map(),
    equipsByID: new Map()
  };

  valorantData.Characters?.forEach(char => {
    if (char.Name !== "Null UI Data!" && char.IsEnabled) {
      maps.characters.set(char.ID, {
        name: char.Name,
        id: char.ID,
        assetName: char.AssetName
      });
    }
  });

  valorantData.Maps?.forEach(map => {
    if (map.Name !== "Null UI Data!" && map.IsEnabled) {
      maps.mapsByID.set(map.ID, {
        name: map.Name,
        id: map.ID,
        assetName: map.AssetName
      });
    }
  });

  valorantData.Skins?.forEach(skin => {
    if (skin.IsEnabled) {
      maps.skinsByID.set(skin.ID, {
        name: skin.Name,
        id: skin.ID,
        assetName: skin.AssetName
      });
    }
  });

  valorantData.SkinLevels?.forEach(level => {
    if (level.IsEnabled) {
      maps.skinLevelsByID.set(level.ID, {
        name: level.Name,
        id: level.ID,
        assetName: level.AssetName
      });
    }
  });

  valorantData.Equips?.forEach(equip => {
    if (equip.IsEnabled) {
      maps.equipsByID.set(equip.ID, {
        name: equip.Name,
        id: equip.ID,
        assetName: equip.AssetName
      });
    }
  });

  return maps;
};

const dataMaps = createDataMaps();
console.log(`[DATA] Created mappings - Characters: ${dataMaps.characters.size}, Maps: ${dataMaps.mapsByID.size}, Skins: ${dataMaps.skinsByID.size}, Skin Levels: ${dataMaps.skinLevelsByID.size}`);

const SKIN_TIERS = {
  '0cebb8be-46d7-c12a-d306-e9907bfc5a25': { name: 'Deluxe', emoji: '🟢', color: 0x009587 },
  'e046854e-406c-37f4-6607-19a9ba8426fc': { name: 'Exclusive', emoji: '🟡', color: 0xf1b82d },
  '60bca009-4182-7998-dee7-b8a2558dc369': { name: 'Premium', emoji: '🟣', color: 0xd1548d },
  '12683d76-48d7-84a3-4e09-6985794f0445': { name: 'Select', emoji: '🔵', color: 0x5a9fe2 },
  '411e4a55-4e59-7757-41f0-86a53f101bb5': { name: 'Ultra', emoji: '🟠', color: 0xefeb65 }
};

const CURRENCY_EMOJIS = {
  VP: '💎',
  R: '⚡',
  KC: '🪙'
};

class UserDatabase {
  constructor() {
    this.users = this.loadUsers();
  }

  loadUsers() {
    try {
      if (fs.existsSync(USERS_DB_PATH)) {
        const data = fs.readFileSync(USERS_DB_PATH, "utf8");
        console.log(`[DB] Loaded ${Object.keys(JSON.parse(data)).length} users from database`);
        return JSON.parse(data);
      }
    } catch (error) {
      console.error("[DB] Error loading users:", error.message);
    }
    console.log("[DB] Creating new user database");
    return {};
  }

  saveUsers() {
    try {
      fs.writeFileSync(USERS_DB_PATH, JSON.stringify(this.users, null, 2));
      console.log(`[DB] Saved ${Object.keys(this.users).length} users to database`);
    } catch (error) {
      console.error("[DB] Error saving users:", error.message);
    }
  }

  getUser(discordId) {
    return this.users[discordId];
  }

  setUser(discordId, userData) {
    this.users[discordId] = {
      ...userData,
      lastUpdated: new Date().toISOString(),
      discordId,
      watchlist: userData.watchlist || []
    };
    this.saveUsers();
    console.log(`[DB] User ${discordId} saved to database`);
  }

  addToWatchlist(discordId, skinName) {
    const user = this.getUser(discordId);
    if (!user) return false;
    
    if (!user.watchlist) user.watchlist = [];
    
    const exists = user.watchlist.some(skin => 
      skin.toLowerCase().includes(skinName.toLowerCase()) || 
      skinName.toLowerCase().includes(skin.toLowerCase())
    );
    
    if (exists) return false;
    
    user.watchlist.push(skinName);
    this.setUser(discordId, user);
    return true;
  }

  removeFromWatchlist(discordId, skinName) {
    const user = this.getUser(discordId);
    if (!user || !user.watchlist) return false;
    
    const originalLength = user.watchlist.length;
    user.watchlist = user.watchlist.filter(skin => 
      !skin.toLowerCase().includes(skinName.toLowerCase()) && 
      !skinName.toLowerCase().includes(skin.toLowerCase())
    );
    
    if (user.watchlist.length === originalLength) return false;
    
    this.setUser(discordId, user);
    return true;
  }

  getWatchlist(discordId) {
    const user = this.getUser(discordId);
    return user?.watchlist || [];
  }

  removeUser(discordId) {
    delete this.users[discordId];
    this.saveUsers();
    console.log(`[DB] User ${discordId} removed from database`);
  }

  getAllUsers() {
    return this.users;
  }

  isTokenExpired(userData) {
    if (!userData?.accessToken) return true;
    return minutesLeft(userData.accessToken) <= 2;
  }
}

function getAccessTokenExpiryMs(accessToken) {
  try {
    const [, payloadB64] = accessToken.split(".");
    const payload = JSON.parse(Buffer.from(payloadB64, "base64").toString("utf8"));
    return typeof payload.exp === "number" ? payload.exp * 1000 : null;
  } catch {
    return null;
  }
}

function minutesLeft(accessToken) {
  const expMs = getAccessTokenExpiryMs(accessToken);
  if (!expMs) return 0;
  return Math.max(0, Math.floor((expMs - Date.now()) / 60000));
}

const userDB = new UserDatabase();
const client = new Client({ intents: [GatewayIntentBits.Guilds] });

let CLIENT_VERSION = "release-09.08-shipping-7-2916535";

async function initClientVersion() {
  try {
    const { data } = await axios.get("https://valorant-api.com/v1/version");
    const v = data?.data?.riotClientVersion;
    if (v) {
      CLIENT_VERSION = v;
      console.log("[CLIENT] Riot ClientVersion:", CLIENT_VERSION);
    }
  } catch (e) {
    console.warn("[CLIENT] Failed to fetch version, using fallback:", CLIENT_VERSION);
  }
}

async function withRiotRetry(auth, callFn, onNeedRelink) {
  try {
    return await callFn({ accessToken: auth.accessToken, entitlementsToken: auth.entitlementsToken });
  } catch (err) {
    const status = err?.response?.status;
    const stillValid = minutesLeft(auth.accessToken) > 2;

    if (status === 401 && !stillValid) {
      await onNeedRelink();
      throw new Error("Access token expired");
    }

    if ((status === 401 || status === 403) && stillValid) {
      try {
        console.log(`[RETRY] Refreshing entitlements for ${auth.riotId || 'user'}`);
        const newEnt = await getEntitlementsWithRetry(auth.accessToken);
        auth.entitlementsToken = newEnt;
        
        const userData = userDB.getUser(auth.discordId) || auth;
        userDB.saveUser(auth.discordId, { ...userData, entitlementsToken: newEnt, lastUpdated: new Date().toISOString() });

        return await callFn({ accessToken: auth.accessToken, entitlementsToken: newEnt });
      } catch (e2) {
        if (minutesLeft(auth.accessToken) <= 2) {
          await onNeedRelink();
          throw new Error("Access token expiring; relink needed");
        }
        throw e2;
      }
    }

    throw err;
  }
}

const commands = [
  new SlashCommandBuilder()
    .setName("login")
    .setDescription("Get the Riot login link"),

  new SlashCommandBuilder()
    .setName("link")
    .setDescription("Link your Riot account with redirect URL")
    .addStringOption(option =>
      option.setName("url")
        .setDescription("The full redirect URL from playvalorant.com")
        .setRequired(true)
    ),

  new SlashCommandBuilder()
    .setName("shop")
    .setDescription("Show your Valorant daily shop"),

  new SlashCommandBuilder()
    .setName("unlink")
    .setDescription("Remove your linked Riot account"),

  new SlashCommandBuilder()
    .setName("status")
    .setDescription("Check your account link status"),

  new SlashCommandBuilder()
    .setName("balance")
    .setDescription("Check your VALORANT wallet balances"),

  new SlashCommandBuilder()
    .setName("mmr")
    .setDescription("View your competitive rank and MMR"),

  new SlashCommandBuilder()
    .setName("inventory")
    .setDescription("View your equipped weapon loadout"),

  new SlashCommandBuilder()
    .setName("matches")
    .setDescription("View your recent match history")
    .addIntegerOption(option =>
      option.setName("count")
        .setDescription("Number of matches to show (max 20)")
        .setMinValue(1)
        .setMaxValue(20)
        .setRequired(false)
    ),

  new SlashCommandBuilder()
    .setName("agents")
    .setDescription("View information about Valorant agents")
    .addStringOption(option =>
      option.setName("name")
        .setDescription("Agent name to search for")
        .setRequired(false)
    ),

  new SlashCommandBuilder()
    .setName("maps")
    .setDescription("View information about Valorant maps")
    .addStringOption(option =>
      option.setName("name")
        .setDescription("Map name to search for")
        .setRequired(false)
    ),

  new SlashCommandBuilder()
    .setName("watchlist")
    .setDescription("Manage your skin watchlist for alerts")
    .addSubcommand(subcommand =>
      subcommand
        .setName("add")
        .setDescription("Add a skin to your watchlist")
        .addStringOption(option =>
          option.setName("skin")
            .setDescription("Skin name to watch for")
            .setRequired(true)
        )
    )
    .addSubcommand(subcommand =>
      subcommand
        .setName("remove")
        .setDescription("Remove a skin from your watchlist")
        .addStringOption(option =>
          option.setName("skin")
            .setDescription("Skin name to remove")
            .setRequired(true)
        )
    )
    .addSubcommand(subcommand =>
      subcommand
        .setName("list")
        .setDescription("View your current watchlist")
    )
    .addSubcommand(subcommand =>
      subcommand
        .setName("preset")
        .setDescription("Add popular skin collections to your watchlist")
        .addStringOption(option =>
          option.setName("preset")
            .setDescription("Choose a preset")
            .setRequired(true)
            .addChoices(
              { name: "Popular Vandals", value: "popular_vandals" },
              { name: "Popular Phantoms", value: "popular_phantoms" },
              { name: "All Popular Skins", value: "all_popular" },
              { name: "Clear All", value: "clear_all" }
            )
        )
    ),
].map(cmd => cmd.toJSON());

const rest = new REST({ version: "10" }).setToken(DISCORD_TOKEN);

(async () => {
  try {
    console.log("Registering commands...");
    if (GUILD_ID) {
      await rest.put(Routes.applicationGuildCommands(CLIENT_ID, GUILD_ID), { body: commands });
      console.log(`Commands registered to guild ${GUILD_ID} (instant update).`);
    } else {
    await rest.put(Routes.applicationCommands(CLIENT_ID), { body: commands });
      console.log("Commands registered globally (may take up to 1 hour).");
    }
  } catch (err) {
    console.error("Command registration failed:", err);
  }
})();

function extractAccessToken(url) {
  console.log(`[EXTRACT] Input URL: ${url.substring(0, 150)}...`);
  
  const hashIndex = url.indexOf("#");
  const queryIndex = url.indexOf("?");
  
  let params;
  if (hashIndex !== -1) {
    params = url.substring(hashIndex + 1);
    console.log(`[EXTRACT] Using hash params: ${params.substring(0, 100)}...`);
  } else if (queryIndex !== -1) {
    params = url.substring(queryIndex + 1);
    console.log(`[EXTRACT] Using query params: ${params.substring(0, 100)}...`);
  } else {
    console.log(`[EXTRACT] No hash or query params found`);
    return null;
  }
  
  const urlParams = new URLSearchParams(params);
  const token = urlParams.get("access_token");
  
  console.log(`[EXTRACT] Found access_token: ${token ? `Yes (${token.length} chars)` : 'No'}`);
  return token;
}

async function getEntitlements(accessToken) {
  await new Promise(resolve => setTimeout(resolve, 1000));
  
  const r = await axios.post(
    "https://entitlements.auth.riotgames.com/api/token/v1",
    {},
    { 
      headers: { 
        Authorization: `Bearer ${accessToken}`,
        "User-Agent": "RiotClient/70.0.1.5289536.4835101 rso-auth (Windows;10;;Professional, x64)",
        "X-Riot-ClientPlatform": clientPlatformB64(),
        "X-Riot-ClientVersion": CLIENT_VERSION
      },
      timeout: 10000
    }
  );
  return r.data.entitlements_token;
}

async function getUserInfo(accessToken) {
  const r = await axios.get("https://auth.riotgames.com/userinfo", {
    headers: { 
      Authorization: `Bearer ${accessToken}`,
      "User-Agent": "RiotClient/70.0.1.5289536.4835101 rso-auth (Windows;10;;Professional, x64)"
    },
  });
  return r.data;
}

function clientPlatformB64() {
  return Buffer.from(JSON.stringify({
    platformType: "PC",
    platformOS: "Windows", 
    platformOSVersion: "10.0.19042.1.256.64bit",
    platformChipset: "Unknown",
  })).toString("base64");
}

async function getEntitlementsWithRetry(accessToken, retries = 3) {
  for (let i = 0; i < retries; i++) {
    try {
      console.log(`[ENTITLEMENTS] Attempt ${i + 1}/${retries}`);

      if (i > 0) {
        const delay = Math.min(1000 * Math.pow(2, i), 5000);
        console.log(`[ENTITLEMENTS] Waiting ${delay}ms before retry...`);
        await new Promise(resolve => setTimeout(resolve, delay));
      }
      
      const response = await axios.post(
        "https://entitlements.auth.riotgames.com/api/token/v1",
        {},
        { 
          headers: { 
            Authorization: `Bearer ${accessToken}`,
            "User-Agent": "RiotClient/70.0.1.5289536.4835101 rso-auth (Windows;10;;Professional, x64)",
            "X-Riot-ClientPlatform": clientPlatformB64(),
            "X-Riot-ClientVersion": CLIENT_VERSION,
            "Accept": "application/json",
            "Content-Type": "application/json"
          },
          timeout: 15000,
          validateStatus: function (status) {
            return status < 500;
          }
        }
      );
      
      if (response.status === 403) {
        console.log(`[ENTITLEMENTS] Got 403, this might be a Cloudflare block`);
        if (i === retries - 1) {
          throw new Error("Blocked by Cloudflare - try using a VPN or different network");
        }
        continue;
      }
      
      if (response.status === 200) {
        console.log(`[ENTITLEMENTS] Success on attempt ${i + 1}`);
        return response.data.entitlements_token;
      }
      
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      
    } catch (error) {
      console.log(`[ENTITLEMENTS] Attempt ${i + 1} failed:`, error.message);
      
      if (i === retries - 1) {
        if (error.response?.status === 403) {
          throw new Error("Access blocked by Cloudflare. Try:\n1. Using a VPN\n2. Different network/IP\n3. Waiting a few hours\n4. The token might be expired");
        }
        throw error;
      }
    }
  }
}

async function fetchStorefront({ region, puuid, accessToken, entitlementsToken }) {
  console.log(`[STOREFRONT] Fetching storefront for ${region} (v3 POST endpoint)`);
  const url = `https://pd.${region}.a.pvp.net/store/v3/storefront/${puuid}`;
  const headers = {
    Authorization: `Bearer ${accessToken}`,
    "X-Riot-Entitlements-JWT": entitlementsToken,
    "X-Riot-ClientVersion": CLIENT_VERSION,
    "X-Riot-ClientPlatform": clientPlatformB64(),
  };
  const { data } = await axios.post(url, {}, { headers });
  console.log(`[STOREFRONT] Response received - Daily offers: ${data.SkinsPanelLayout?.SingleItemOffers?.length || 0}, Bundle: ${data.FeaturedBundle?.Bundle ? 'Yes' : 'No'}`);
  return data;
}

async function fetchWallet({ region, puuid, accessToken, entitlementsToken }) {
  console.log(`[WALLET] Fetching wallet for ${region} with required headers`);
  const url = `https://pd.${region}.a.pvp.net/store/v1/wallet/${puuid}`;
  const headers = {
    Authorization: `Bearer ${accessToken}`,
    "X-Riot-Entitlements-JWT": entitlementsToken,
    "X-Riot-ClientVersion": CLIENT_VERSION,
    "X-Riot-ClientPlatform": clientPlatformB64(),
  };
  const { data } = await axios.get(url, { headers });
  console.log(`[WALLET] Response received, found ${Object.keys(data.Balances || {}).length} currency types`);
  return data.Balances || {};
}

async function fetchMMR({ region, puuid, accessToken, entitlementsToken }) {
  console.log(`[MMR] Fetching MMR for ${region}, PUUID: ${puuid}`);
  const url = `https://pd.${region}.a.pvp.net/mmr/v1/players/${puuid}/competitiveupdates`;
  const headers = {
    Authorization: `Bearer ${accessToken}`,
    "X-Riot-Entitlements-JWT": entitlementsToken,
    "X-Riot-ClientVersion": CLIENT_VERSION,
    "X-Riot-ClientPlatform": clientPlatformB64(),
  };
  console.log(`[MMR] Making request to: ${url}`);
  const { data } = await axios.get(url, { headers });
  console.log(`[MMR] Response received successfully`);
  return data;
}

async function fetchInventory({ region, puuid, accessToken, entitlementsToken }) {
  console.log(`[INVENTORY] Fetching inventory for ${region}, PUUID: ${puuid}`);
  const url = `https://pd.${region}.a.pvp.net/personalization/v2/players/${puuid}/playerloadout`;
  const headers = {
    Authorization: `Bearer ${accessToken}`,
    "X-Riot-Entitlements-JWT": entitlementsToken,
    "X-Riot-ClientVersion": CLIENT_VERSION,
    "X-Riot-ClientPlatform": clientPlatformB64(),
  };
  console.log(`[INVENTORY] Making request to: ${url}`);
  const { data } = await axios.get(url, { headers });
  console.log(`[INVENTORY] Response received with ${data.Guns?.length || 0} weapons`);
  console.log(`[INVENTORY] First 3 weapons:`, data.Guns?.slice(0, 3).map(g => ({ ID: g.ID, SkinLevelID: g.SkinLevelID })));
  return data;
}

async function fetchMatchHistory({ region, puuid, accessToken, entitlementsToken, count = 10 }) {
  console.log(`[MATCHES] Fetching ${count} matches for ${region}, PUUID: ${puuid}`);
  const url = `https://pd.${region}.a.pvp.net/match-history/v1/history/${puuid}?startIndex=0&endIndex=${count}`;
  const headers = {
    Authorization: `Bearer ${accessToken}`,
    "X-Riot-Entitlements-JWT": entitlementsToken,
    "X-Riot-ClientVersion": CLIENT_VERSION,
    "X-Riot-ClientPlatform": clientPlatformB64(),
  };
  console.log(`[MATCHES] Making request to: ${url}`);
  const { data } = await axios.get(url, { headers });
  console.log(`[MATCHES] Response received with ${data.History?.length || 0} matches`);
  if (data.History?.length > 0) {
    console.log(`[MATCHES] First match:`, data.History[0]);
    console.log(`[MATCHES] Match structure:`, Object.keys(data.History[0]));
  }
  return data;
}

function parseBalances(balances) {
  const VP = balances["85ad13f7-3d1b-5128-9eb2-7cd8ee0b5741"] ?? 0;
  const Radianite = balances["e59aa87c-4cbf-517a-5983-6e81511be9b7"] ?? 0;
  const KC = balances["85ca954a-41f2-ce94-9b45-8ca3dd39a00d"] ?? 0;
  return { 
    VP, 
    R: Radianite, 
    KC, 
    raw: balances 
  };
}

function buildPriceMap(store) {
  const map = new Map();
  for (const o of (store.SkinsPanelLayout?.SingleItemStoreOffers || [])) {
    const levelId = o.Rewards?.[0]?.ItemID;
    const vp = levelId ? (Object.values(o.Cost || {})[0] || 0) : 0;
    if (levelId) map.set(levelId, vp);
  }
  return map;
}

async function resolveOffers(levelUuids) {
  if (!levelUuids.length) return [];

  console.log(`[RESOLVE] Fetching skin data for ${levelUuids.length} offers`);
  
  const results = [];
  const fallbackLevels = [];

  for (const levelUuid of levelUuids) {
    console.log(`[RESOLVE] Processing level ${levelUuid}`);
    
    const localSkinLevel = dataMaps.skinLevelsByID.get(levelUuid);
    if (localSkinLevel) {
      console.log(`[RESOLVE] Found locally: ${localSkinLevel.name}`);
      
      let weaponName = "Unknown Weapon";
      const skinName = localSkinLevel.name.toLowerCase();
      
      const weaponKeywords = ["vandal", "phantom", "operator", "sheriff", "ghost", "frenzy", "classic", "shorty", "bucky", "judge", "spectre", "stinger", "bulldog", "guardian", "marshal", "odin", "ares", "knife"];
      for (const weapon of weaponKeywords) {
        if (skinName.includes(weapon)) {
          weaponName = weapon.charAt(0).toUpperCase() + weapon.slice(1);
          break;
        }
      }

      results.push({
        levelUuid,
        name: getSkinName(levelUuid) || localSkinLevel.name,
        icon: getSkinIcon(levelUuid),
        weapon: weaponName,
        tierUuid: null
      });
    } else {
      fallbackLevels.push(levelUuid);
    }
  }

  if (fallbackLevels.length > 0) {
    console.log(`[RESOLVE] Falling back to API for ${fallbackLevels.length} levels`);
    
    try {
      const [skinsResp, weaponsResp] = await Promise.all([
        axios.get("https://valorant-api.com/v1/weapons/skins"),
        axios.get("https://valorant-api.com/v1/weapons")
      ]);
      
      const allSkins = skinsResp.data?.data || [];
      const allWeapons = weaponsResp.data?.data || [];

      for (const levelUuid of fallbackLevels) {
        try {
          const { data: levelResp } = await axios.get(`https://valorant-api.com/v1/weapons/skinlevels/${levelUuid}`);
          const level = levelResp?.data || {};

          const parentSkin = allSkins.find(s => (s.levels || []).some(l => l.uuid === levelUuid));
          
          let weaponName = "Unknown Weapon";
          if (parentSkin) {
            const weapon = allWeapons.find(w => 
              w.skins && w.skins.some(s => s.uuid === parentSkin.uuid)
            );
            if (weapon) {
              weaponName = weapon.displayName;
            }
          }

          console.log(`[RESOLVE] API: ${level.displayName} -> ${weaponName}`);

          let tierUuid = null;
          if (parentSkin && parentSkin.contentTierUuid) {
            tierUuid = parentSkin.contentTierUuid;
          }

          results.push({
            levelUuid,
            name: level.displayName || "Unknown",
            icon: level.displayIcon || null,
            weapon: weaponName,
            tierUuid: tierUuid
          });
        } catch (error) {
          console.log(`[RESOLVE] Failed to resolve ${levelUuid} via API:`, error.message);
          results.push({
            levelUuid,
            name: "Unknown Skin",
            icon: null,
            weapon: "Unknown Weapon",
            tierUuid: null
          });
        }
      }
    } catch (error) {
      console.error(`[RESOLVE] API fallback failed:`, error.message);

      for (const levelUuid of fallbackLevels) {
        results.push({
          levelUuid,
          name: "Unknown Skin",
          icon: null,
          weapon: "Unknown Weapon",
          tierUuid: null
        });
      }
    }
  }

  return results;
}

async function resolveBundleItems(bundleItems) {
  if (!bundleItems.length) return [];

  console.log(`[BUNDLE] Resolving ${bundleItems.length} bundle items`);
  const results = [];

  for (const item of bundleItems) {
    const itemId = item.Item.ItemID;
    const itemType = item.Item.ItemTypeID;
    const basePrice = item.BasePrice;

    console.log(`[BUNDLE] Processing ${itemType}: ${itemId}`);

    try {
      let itemData = null;
      
      const localSkinLevel = dataMaps.skinLevelsByID.get(itemId);
      const localSkin = dataMaps.skinsByID.get(itemId);
      
      if (localSkinLevel) {
        itemData = {
          name: localSkinLevel.name,
          icon: getSkinIcon(itemId),
          type: "Weapon Skin"
        };
        console.log(`[BUNDLE] Found locally (skin level): ${localSkinLevel.name}`);
      } else if (localSkin) {
        itemData = {
          name: localSkin.name,
          icon: getSkinIcon(itemId),
          type: "Weapon Skin"
        };
        console.log(`[BUNDLE] Found locally (skin): ${localSkin.name}`);
      } else if (itemType === "e7c63390-eda7-46e0-bb7a-a6abdacd2433") {
        try {
          const { data } = await axios.get(`https://valorant-api.com/v1/weapons/skinlevels/${itemId}`);
          itemData = {
            name: data.data.displayName || "Unknown Skin",
            icon: data.data.displayIcon || null,
            type: "Weapon Skin"
          };
        } catch (apiError) {
          console.log(`[BUNDLE] API failed for skin level ${itemId}, using fallback`);
          itemData = {
            name: "Exclusive Weapon Skin",
            icon: null,
            type: "Weapon Skin"
          };
        }
      } else if (itemType === "dd3bf334-87f3-40bd-b043-682a57a8dc3a") {
        try {
          const { data } = await axios.get(`https://valorant-api.com/v1/buddies/levels/${itemId}`);
          itemData = {
            name: data.data.displayName || "Unknown Buddy",
            icon: data.data.displayIcon || null,
            type: "Gun Buddy"
          };
        } catch (apiError) {
          console.log(`[BUNDLE] API failed for buddy ${itemId}, using fallback`);
          itemData = {
            name: "Exclusive Gun Buddy",
            icon: null,
            type: "Gun Buddy"
          };
        }
      } else if (itemType === "d5f120f8-ff8c-4aac-92ea-f2b5acbe9475") {
        try {
          const { data } = await axios.get(`https://valorant-api.com/v1/sprays/levels/${itemId}`);
          itemData = {
            name: data.data.displayName || "Unknown Spray",
            icon: data.data.displayIcon || null,
            type: "Spray"
          };
        } catch (apiError) {
          console.log(`[BUNDLE] API failed for spray ${itemId}, using fallback`);
          itemData = {
            name: "Exclusive Spray",
            icon: null,
            type: "Spray"
          };
        }
      } else if (itemType === "3f296c07-64c3-494c-923b-fe692a4fa1bd") {
        try {
          const { data } = await axios.get(`https://valorant-api.com/v1/playercards/${itemId}`);
          itemData = {
            name: data.data.displayName || "Unknown Card",
            icon: data.data.displayIcon || null,
            type: "Player Card"
          };
        } catch (apiError) {
          console.log(`[BUNDLE] API failed for player card ${itemId}, using fallback`);
          itemData = {
            name: "Exclusive Player Card",
            icon: null,
            type: "Player Card"
          };
        }
      } else {
        console.log(`[BUNDLE] Unknown item type ${itemType}, using fallback`);
        itemData = {
          name: "Exclusive Bundle Item",
          icon: null,
          type: "Bundle Item"
        };
      }

      results.push({
        ...itemData,
        price: basePrice,
        itemId
      });

    } catch (error) {
      console.log(`[BUNDLE] Failed to resolve ${itemType} ${itemId}:`, error.message);
      results.push({
        name: `Unknown Item`,
        icon: null,
        type: `Unknown (${itemType})`,
        price: basePrice,
        itemId
      });
    }
  }

  return results;
}

function formatTime(seconds) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return `${hours}h ${minutes}m`;
}

const COMPETITIVE_TIERS = {
  0: "Unranked",
  3: "Iron 1", 4: "Iron 2", 5: "Iron 3",
  6: "Bronze 1", 7: "Bronze 2", 8: "Bronze 3",
  9: "Silver 1", 10: "Silver 2", 11: "Silver 3",
  12: "Gold 1", 13: "Gold 2", 14: "Gold 3",
  15: "Platinum 1", 16: "Platinum 2", 17: "Platinum 3",
  18: "Diamond 1", 19: "Diamond 2", 20: "Diamond 3",
  21: "Ascendant 1", 22: "Ascendant 2", 23: "Ascendant 3",
  24: "Immortal 1", 25: "Immortal 2", 26: "Immortal 3",
  27: "Radiant"
};

function getRankEmoji(tier) {
  if (tier >= 27) return "☄️";
  if (tier >= 24) return "💜";
  if (tier >= 21) return "💚";
  if (tier >= 18) return "💎";
  if (tier >= 15) return "🔥";
  if (tier >= 12) return "🥇";
  if (tier >= 9) return "🥈";
  if (tier >= 6) return "🥉";
  if (tier >= 3) return "⚫";
  return "❓";
}

function getCharacterName(characterId) {
  const character = dataMaps.characters.get(characterId);
  return character ? character.name : "Unknown Agent";
}

function getMapName(mapId) {
  const map = dataMaps.mapsByID.get(mapId);
  return map ? map.name : "Unknown Map";
}

function getSkinName(skinId) {
  const skin = dataMaps.skinsByID.get(skinId);
  return skin ? skin.name : "Unknown Skin";
}

function getSkinLevelName(skinLevelId) {
  const skinLevel = dataMaps.skinLevelsByID.get(skinLevelId);
  return skinLevel ? skinLevel.name : "Unknown Skin Level";
}

function getEquipName(equipId) {
  const equip = dataMaps.equipsByID.get(equipId);
  return equip ? equip.name : "Unknown Equipment";
}

function getWeaponName(weaponId) {
  const equip = dataMaps.equipsByID.get(weaponId);
  if (equip) {
    return equip.name;
  }
  const weaponMap = {
    "9c82e19d-4575-0200-1a81-3eacf00cf872": "Vandal",
    "ae3de142-4d85-2547-dd26-4e90bed35cf7": "Bulldog", 
    "ee8e8d15-496b-07ac-e5f6-8fae5d4c7b1a": "Phantom",
    "63e6c2b6-4a8e-869c-3d4c-e38355226584": "Odin",
    "55d8a0f4-4274-ca67-fe2c-06ab45efdf58": "Ares",
    "4ade7faa-4cf1-8376-95ef-39884480959b": "Guardian",
    "a03b24d3-4319-996d-0f8c-94bbfba1dfc7": "Operator",
    "e336c6b8-418d-9340-d77f-7a9e4cfe0702": "Sheriff",
    "42da8ccc-40d5-affc-beec-15aa47b42eda": "Shorty",
    "ec845bf4-4f79-ddda-a3da-0db3774b2794": "Spectre",
    "f7e1b454-4ad4-1063-ec0a-159e56b58941": "Stinger",
    "29a0cfab-485b-f5d5-779a-b59f85e204a8": "Ghost",
    "1baa85b4-4c70-1284-64bb-6481dfc3bb4e": "Frenzy",
    "c5de005c-4bdc-26a7-a47d-c295eaaae9d8": "Classic",
    "910be174-449b-c412-ab22-d0873436b21b": "Bucky",
    "44d4e95c-4157-0037-81b2-17841bf2e8e3": "Judge",
    "2f59173c-4bed-b6c3-2191-dea9b58be9c7": "Knife"
  };
  return weaponMap[weaponId] || "Unknown Weapon";
}

function getWeaponEmoji(weaponName) {
  const emojiMap = {
    "Vandal": "🔥", "Phantom": "👻", "Guardian": "🎯", "Bulldog": "🐕",
    "Spectre": "⚡", "Stinger": "🐝", 
    "Operator": "🎭", "Marshal": "🏹",
    "Sheriff": "🤠", "Ghost": "👤", "Frenzy": "💥", "Classic": "📱", "Shorty": "🔫",
    "Bucky": "💨", "Judge": "⚖️",
    "Odin": "⚔️", "Ares": "🔨",
    "Knife": "🗡️"
  };
  return emojiMap[weaponName] || "🔫";
}

function getSkinTierIcon(skinUuid) {
  const skin = dataMaps.skinsByID.get(skinUuid);
  if (!skin) return null;
  
  const skinData = valorantData.Skins?.find(s => s.ID === skinUuid);
  if (!skinData) return null;
  
  const tierUuid = skinData.ContentTierUuid;
  if (!tierUuid) return null;
  
  const tier = valorantData.ContentTiers?.find(t => t.ID === tierUuid);
  return tier ? tier.HighResIcon : null;
}


function getSkinIcon(uuid) {
  const skin = dataMaps.skinsByID.get(uuid);
  if (!skin) return null;
  
  const skinData = valorantData.Skins?.find(s => s.ID === uuid);
  return skinData ? skinData.DisplayIcon : null;
}

function findSkinFromLevel(levelUuid) {
  const skinLevel = valorantData.SkinLevels?.find(sl => sl.ID === levelUuid);
  if (!skinLevel) return null;
  
  const parentSkin = valorantData.Skins?.find(s => 
    s.Levels && s.Levels.some(l => l === levelUuid)
  );
  return parentSkin;
}

function getSkinTier(skinUuidOrLevelUuid) {
  let skinData = valorantData.Skins?.find(s => s.ID === skinUuidOrLevelUuid);
  
  if (!skinData) {
    skinData = findSkinFromLevel(skinUuidOrLevelUuid);
  }
  
  if (!skinData || !skinData.ContentTierUuid) return null;
  
  return SKIN_TIERS[skinData.ContentTierUuid] || null;
}

function getSkinTierEmoji(skinUuidOrLevelUuid) {
  const tier = getSkinTier(skinUuidOrLevelUuid);
  return tier ? tier.emoji : '⚪';
}

function getSkinTierColor(skinUuidOrLevelUuid) {
  const tier = getSkinTier(skinUuidOrLevelUuid);
  return tier ? tier.color : 0x808080;
}

async function resolveInventorySkins(guns) {
  const results = [];
  
  console.log(`[INVENTORY] Resolving ${guns.length} weapons, showing all`);
  
  for (const gun of guns) {
    try {
      console.log(`[INVENTORY] Processing weapon ID: ${gun.ID}, SkinLevel: ${gun.SkinLevelID}`);
      

      let weaponName = getWeaponName(gun.ID);
      

      const localSkinLevel = dataMaps.skinLevelsByID.get(gun.SkinLevelID);
      if (localSkinLevel) {
        console.log(`[INVENTORY] Found locally: ${weaponName} -> ${localSkinLevel.name}`);
        const skinIcon = getSkinIcon(gun.SkinLevelID);
        results.push({
          weapon: weaponName,
          skinName: getSkinName(gun.SkinLevelID) || localSkinLevel.name,
          skinIcon: skinIcon,
        });
      } else {
        console.log(`[INVENTORY] Falling back to API for skin level: ${gun.SkinLevelID}`);
        
        try {

          const [weaponsResp, skinLevelResp] = await Promise.all([
            axios.get("https://valorant-api.com/v1/weapons"),
            axios.get(`https://valorant-api.com/v1/weapons/skinlevels/${gun.SkinLevelID}`)
          ]);
          
          const allWeapons = weaponsResp.data?.data || [];
          const skinData = skinLevelResp.data?.data || {};
          
          let actualWeaponName = weaponName;
          let skinIcon = skinData.displayIcon;
          let skinVideo = skinData.streamedVideo;
          
          const weapon = allWeapons.find(w => w.uuid === gun.ID);
          if (weapon && weapon.displayName) {
            actualWeaponName = weapon.displayName;
          }
          
          const weaponFromSkin = allWeapons.find(w => 
            w.skins && w.skins.some(s => 
              s.levels && s.levels.some(l => l.uuid === gun.SkinLevelID)
            )
          );
          if (weaponFromSkin) {
            actualWeaponName = weaponFromSkin.displayName;
            
            if (!skinIcon) {
              const parentSkin = weaponFromSkin.skins.find(s => 
                s.levels && s.levels.some(l => l.uuid === gun.SkinLevelID)
              );
              if (parentSkin && parentSkin.displayIcon) {
                skinIcon = parentSkin.displayIcon;
                console.log(`[INVENTORY] Using parent skin icon: ${parentSkin.displayIcon}`);
              } else if (parentSkin && parentSkin.levels && parentSkin.levels[0] && parentSkin.levels[0].displayIcon) {
                skinIcon = parentSkin.levels[0].displayIcon;
                console.log(`[INVENTORY] Using level 1 skin icon: ${parentSkin.levels[0].displayIcon}`);
              } else if (skinVideo) {
                skinIcon = skinVideo;
                console.log(`[INVENTORY] Using streamed video as image: ${skinVideo}`);
              }
            }
          } else if (!skinIcon && skinVideo) {
            skinIcon = skinVideo;
            console.log(`[INVENTORY] Using streamed video as fallback: ${skinVideo}`);
          }
          
          console.log(`[INVENTORY] API Response for ${gun.SkinLevelID}:`, JSON.stringify(skinData, null, 2));
          console.log(`[INVENTORY] Resolved via API: ${actualWeaponName} -> ${skinData.displayName}`);
          console.log(`[INVENTORY] Final icon URL: ${skinIcon || 'No icon available'}`);
          
          results.push({
            weapon: actualWeaponName,
            skinName: skinData.displayName || "Unknown Skin",
            skinIcon: skinIcon,
          });
        } catch (error) {
          console.log(`[INVENTORY] Failed to resolve weapon ${gun.ID} with skin ${gun.SkinLevelID}:`, error.message);
          
          results.push({
            weapon: weaponName,
            skinName: "Unknown Skin",
            skinIcon: null,
          });
        }
      }
    } catch (error) {
      console.log(`[INVENTORY] Error processing weapon ${gun.ID}:`, error.message);
      results.push({
        weapon: getWeaponName(gun.ID),
        skinName: "Unknown Skin",
        skinIcon: null,
      });
    }
  }
  
  return results;
}

function createSkinEmbed({ 
  skinData, 
  price, 
  offerIndex, 
  totalOffers,
  isWatched = false
}) {
  const tier = skinData.tierUuid ? SKIN_TIERS[skinData.tierUuid] : null;
  const tierEmoji = tier ? tier.emoji : '⚪';
  const tierColor = tier ? tier.color : 0x808080;
  
  console.log(`[SHOP] Tier lookup for ${skinData.name} (${skinData.tierUuid}):`, tier ? `${tier.name} ${tierEmoji}` : 'No tier found');
  
  const watchlistIndicator = isWatched ? '🚨 **WATCHLIST MATCH!** ' : '';
  
  const embed = new EmbedBuilder()
    .setTitle(`${tierEmoji} ${skinData.name}`)
    .setDescription([
      watchlistIndicator ? `${watchlistIndicator}\n` : '',
      `**${price}** ${CURRENCY_EMOJIS.VP} VP`,
      `**Weapon:** ${skinData.weapon}`,
      tier ? `**Tier:** ${tier.name}` : '',
      `**Offer ${offerIndex}** of ${totalOffers}`
    ].filter(Boolean).join('\n'))
    .setColor(isWatched ? 0xff0000 : tierColor)
    .setThumbnail(skinData.icon)
    .setTimestamp()
    .setFooter({ text: isWatched ? `VALORANT Daily Shop • WATCHLIST MATCH!` : `VALORANT Daily Shop` });

  return { embeds: [embed] };
}

function checkWatchlistMatch(skinName, watchlist) {
  if (!watchlist || !watchlist.length) return false;
  
  const normalizedSkinName = skinName.toLowerCase();
  return watchlist.some(watchedSkin => {
    const normalizedWatchedSkin = watchedSkin.toLowerCase();
    return normalizedSkinName.includes(normalizedWatchedSkin) || 
           normalizedWatchedSkin.includes(normalizedSkinName);
  });
}

async function sendWatchlistAlert(userId, matchedSkins) {
  try {
    const user = await client.users.fetch(userId);
    if (!user) return;

    const embed = new EmbedBuilder()
      .setTitle("🚨 WATCHLIST ALERT!")
      .setDescription(`**Your watched skins are in the shop!**\n\n${matchedSkins.map(skin => `🔥 **${skin.name}** - ${skin.price} VP\n**Weapon:** ${skin.weapon}`).join('\n\n')}`)
      .setColor(0xff4554)
      .setTimestamp()
      .setFooter({ text: "Use /shop to see your full daily store!" });

    await user.send({ embeds: [embed] });
    console.log(`[ALERT] Sent watchlist alert to user ${userId} for ${matchedSkins.length} skins`);
  } catch (error) {
    console.error(`[ALERT] Failed to send DM to user ${userId}:`, error.message);
  }
}

client.once("ready", async () => {
  console.log(`Logged in as ${client.user.tag}`);
  
  await initClientVersion();
});

client.on("interactionCreate", async (interaction) => {
  if (!interaction.isChatInputCommand()) return;

  if (interaction.commandName === "login") {
    console.log(`[LOGIN] User ${interaction.user.tag} (${interaction.user.id}) requested login link`);
    
    const nonce = Math.random().toString(36).substring(2, 15);
    const loginUrl = `https://auth.riotgames.com/authorize?client_id=play-valorant-web-prod&redirect_uri=https%3A%2F%2Fplayvalorant.com%2Fopt_in&response_type=token%20id_token&scope=account%20openid&nonce=${nonce}`;
    
    console.log(`[LOGIN] Generated nonce: ${nonce}`);
    
    await interaction.reply({
      content:
        "**Step 1:** Click this link to login:\n" +
        loginUrl + "\n\n" +
        "**Step 2:** After login, copy the full URL from your browser\n" +
        "**Step 3:** Use `/link <paste-url-here>` command",
      ephemeral: true,
    });
  }

  if (interaction.commandName === "link") {
    console.log(`[LINK] User ${interaction.user.tag} (${interaction.user.id}) attempting to link account`);
    
    await interaction.deferReply({ ephemeral: true });
    
    try {
      const url = interaction.options.getString("url");
      console.log(`[LINK] Received URL: ${url.substring(0, 100)}...`);
      
      const accessToken = extractAccessToken(url);
      
      if (!accessToken) {
        console.log(`[LINK] No access token found in URL`);
        await interaction.editReply("❌ No access token found in URL. Make sure you paste the full redirect URL from playvalorant.com");
        return;
      }

      console.log(`[LINK] Getting entitlements...`);
        const entitlementsToken = await getEntitlementsWithRetry(accessToken);
      console.log(`[LINK] Got entitlements token: ${entitlementsToken ? 'Yes' : 'No'}`);
      
      console.log(`[LINK] Getting user info...`);
        const info = await getUserInfo(accessToken);
      console.log(`[LINK] User info - PUUID: ${info?.sub}, Country: ${info?.country}`);

      const region = info?.country?.toLowerCase() === "ind" ? "ap" : "na";
      console.log(`[LINK] Determined region: ${region}`);

      const userData = {
          accessToken,
          entitlementsToken,
          puuid: info.sub,
          region,
        riotId: `${info?.acct?.game_name || 'Unknown'}#${info?.acct?.tag_line || '????'}`,
        country: info?.country || 'Unknown'
      };

      userDB.setUser(interaction.user.id, userData);

      console.log(`[LINK] User ${interaction.user.id} linked successfully`);
      
      const embed = new EmbedBuilder()
        .setTitle("Account Linked Successfully")
        .setDescription(`**Riot ID:** ${userData.riotId}\n**Region:** ${region.toUpperCase()}\n**Country:** ${userData.country}`)
        .setColor(0x00ff00)
        .setFooter({ text: "You can now use /shop command!" })
        .setTimestamp();

      await interaction.editReply({ embeds: [embed] });
      
    } catch (err) {
      console.error(`[LINK] Error:`, err);
      await interaction.editReply(`❌ Failed to link account: ${err.message}`);
    }
  }

  if (interaction.commandName === "unlink") {
    console.log(`[UNLINK] User ${interaction.user.tag} (${interaction.user.id}) unlinking account`);
    
    const userData = userDB.getUser(interaction.user.id);
    if (!userData) {
      await interaction.reply({ content: "❌ You don't have a linked account.", ephemeral: true });
      return;
    }

    userDB.removeUser(interaction.user.id);
    
    const embed = new EmbedBuilder()
      .setTitle("Account Unlinked")
      .setDescription(`Your account **${userData.riotId}** has been unlinked and removed from the database.`)
      .setColor(0xff4655)
      .setTimestamp();

    await interaction.reply({ embeds: [embed], ephemeral: true });
  }

  if (interaction.commandName === "status") {
    console.log(`[STATUS] User ${interaction.user.tag} (${interaction.user.id}) checking status`);
    
    const userData = userDB.getUser(interaction.user.id);
    if (!userData) {
      await interaction.reply({ content: "❌ No linked account found. Use `/login` to get started.", ephemeral: true });
      return;
    }

    const isExpired = userDB.isTokenExpired(userData);
    const statusText = isExpired ? "Token may be expired" : "Active";
    
    const embed = new EmbedBuilder()
      .setTitle("Account Status")
      .addFields(
        { name: "Riot ID", value: userData.riotId, inline: true },
        { name: "Region", value: userData.region.toUpperCase(), inline: true },
        { name: "Status", value: statusText, inline: true },
        { name: "Last Updated", value: `<t:${Math.floor(new Date(userData.lastUpdated).getTime() / 1000)}:R>`, inline: false }
      )
      .setColor(isExpired ? 0xffaa00 : 0x00ff00)
      .setTimestamp();

    if (isExpired) {
      embed.setFooter({ text: "If /shop fails, try /login and /link again" });
    }

    await interaction.reply({ embeds: [embed], ephemeral: true });
  }

  if (interaction.commandName === "balance") {
    console.log(`[BALANCE] User ${interaction.user.tag} (${interaction.user.id}) checking balance`);
    
    let auth = userDB.getUser(interaction.user.id);
    if (!auth) {
      await interaction.reply("❌ You must `/link` your account first. Use `/login` to get started.");
      return;
    }

    if (userDB.isTokenExpired(auth)) {
      const nonce = Math.random().toString(36).slice(2);
      const loginUrl = `https://auth.riotgames.com/authorize?client_id=play-valorant-web-prod&redirect_uri=https%3A%2F%2Fplayvalorant.com%2Fopt_in&response_type=token%20id_token&scope=account%20openid&nonce=${nonce}`;
      await interaction.reply({ content: `⚠️ Your Riot login expired. Relink here:\n${loginUrl}\nThen run \`/link <full-redirect-url>\`.`, ephemeral: true });
      return;
    }

    await interaction.deferReply({ ephemeral: true });

    try {
      const walletBalances = await fetchWallet(auth);
      const balances = parseBalances(walletBalances);
      
      const embed = new EmbedBuilder()
        .setTitle("VALORANT Balance")
        .setDescription(`**Account:** ${auth.riotId}`)
        .addFields(
          { name: "VALORANT Points", value: `${balances.VP} ${CURRENCY_EMOJIS.VP} VP`, inline: true },
          { name: "Radianite Points", value: `${balances.R} ${CURRENCY_EMOJIS.R} R`, inline: true },
          { name: "Kingdom Credits", value: `${balances.KC} ${CURRENCY_EMOJIS.KC} KC`, inline: true }
        )
        .setColor(0x00ff00)
        .setTimestamp()
        .setFooter({ text: `Region: ${auth.region.toUpperCase()}` });

      await interaction.editReply({ embeds: [embed] });
      
      } catch (err) {
      console.error(`[BALANCE] Error:`, err);
      await interaction.editReply(`❌ Failed to fetch balance: ${err.message}`);
      }
  }

  if (interaction.commandName === "mmr") {
    console.log(`[MMR] User ${interaction.user.tag} (${interaction.user.id}) checking MMR`);
    
    let auth = userDB.getUser(interaction.user.id);
    if (!auth) {
      await interaction.reply("❌ You must `/link` your account first. Use `/login` to get started.");
      return;
    }

    if (userDB.isTokenExpired(auth)) {
      const nonce = Math.random().toString(36).slice(2);
      const loginUrl = `https://auth.riotgames.com/authorize?client_id=play-valorant-web-prod&redirect_uri=https%3A%2F%2Fplayvalorant.com%2Fopt_in&response_type=token%20id_token&scope=account%20openid&nonce=${nonce}`;
      await interaction.reply({ content: `⚠️ Your Riot login expired. Relink here:\n${loginUrl}\nThen run \`/link <full-redirect-url>\`.`, ephemeral: true });
      return;
    }

    await interaction.deferReply({ ephemeral: true });

    try {
      const mmrData = await fetchMMR(auth);
      
      if (!mmrData || !mmrData.Matches || mmrData.Matches.length === 0) {
        await interaction.editReply("❌ No competitive matches found. You may need to play ranked matches first.");
        return;
      }

      const competitiveMatches = mmrData.Matches.filter(m => m.TierAfterUpdate > 0);
      
      if (competitiveMatches.length === 0) {
        await interaction.editReply("❌ No ranked matches found. Play some competitive games first!");
        return;
      }

      const latestMatch = competitiveMatches[0];
      const currentTier = latestMatch.TierAfterUpdate || 0;
      const currentRR = latestMatch.RankedRatingAfterUpdate || 0;
      const lastRREarned = latestMatch.RankedRatingEarned || 0;
      
      const competitiveWins = competitiveMatches.filter(m => m.RankedRatingEarned > 0).length;
      const competitiveLosses = competitiveMatches.filter(m => m.RankedRatingEarned < 0).length;
      const totalCompGames = competitiveMatches.length;

      const rankName = COMPETITIVE_TIERS[currentTier] || "Unranked";
      const rankEmoji = getRankEmoji(currentTier);

      const embed = new EmbedBuilder()
        .setTitle(`${rankEmoji} Competitive Rank`)
        .setDescription(`**${auth.riotId}**`)
        .addFields(
          { name: "Current Rank", value: `${rankName}`, inline: true },
          { name: "Current RR", value: `${currentRR} RR`, inline: true },
          { name: "Last Game", value: `${lastRREarned >= 0 ? '+' : ''}${lastRREarned} RR`, inline: true },
          { name: "Wins", value: `${competitiveWins}`, inline: true },
          { name: "Losses", value: `${competitiveLosses}`, inline: true },
          { name: "Total Games", value: `${totalCompGames}`, inline: true }
        )
        .setColor(currentTier >= 15 ? 0x00ff00 : currentTier >= 9 ? 0xffff00 : 0xff0000)
        .setTimestamp()
        .setFooter({ text: `Region: ${auth.region.toUpperCase()}` });

      await interaction.editReply({ embeds: [embed] });
      
    } catch (err) {
      console.error(`[MMR] Full error:`, err);
      await interaction.editReply(`❌ Failed to fetch MMR: ${err.response?.data?.message || err.message}`);
    }
  }

  if (interaction.commandName === "inventory") {
    console.log(`[INVENTORY] User ${interaction.user.tag} (${interaction.user.id}) checking inventory`);
    
    let auth = userDB.getUser(interaction.user.id);
    if (!auth) {
      await interaction.reply("❌ You must `/link` your account first. Use `/login` to get started.");
      return;
    }

    if (userDB.isTokenExpired(auth)) {
      const nonce = Math.random().toString(36).slice(2);
      const loginUrl = `https://auth.riotgames.com/authorize?client_id=play-valorant-web-prod&redirect_uri=https%3A%2F%2Fplayvalorant.com%2Fopt_in&response_type=token%20id_token&scope=account%20openid&nonce=${nonce}`;
      await interaction.reply({ content: `⚠️ Your Riot login expired. Relink here:\n${loginUrl}\nThen run \`/link <full-redirect-url>\`.`, ephemeral: true });
      return;
    }

    await interaction.deferReply({ ephemeral: true });

    try {
      const inventoryData = await fetchInventory(auth);
      const guns = inventoryData.Guns || [];
      
      if (guns.length === 0) {
        await interaction.editReply("❌ No weapon loadout found.");
        return;
      }

      const resolvedSkins = await resolveInventorySkins(guns);
      
      const embeds = [];
      
      const mainEmbed = new EmbedBuilder()
        .setTitle("🔫 Current Loadout")
        .setDescription(`**${auth.riotId}**\n\n*Complete weapon loadout with equipped skins*`)
        .setColor(0x9966ff)
        .setTimestamp()
        .setFooter({ text: `Region: ${auth.region.toUpperCase()} • Showing all ${resolvedSkins.length} weapons` });

      resolvedSkins.forEach((skin, index) => {
        const weaponEmoji = getWeaponEmoji(skin.weapon);
        mainEmbed.addFields({
          name: `${weaponEmoji} ${skin.weapon}`,
          value: `**${skin.skinName}**`,
          inline: true
        });
      });

      embeds.push(mainEmbed);

      const skinsWithImages = resolvedSkins.filter(skin => skin.skinIcon).slice(0, 9);
      
      if (skinsWithImages.length === 0) {
        mainEmbed.setDescription(`**${auth.riotId}**\n\n*Complete weapon loadout with equipped skins*\n\n⚠️ *No skin images available - this may be due to high-level skins or exclusive items*`);
      }
      
      skinsWithImages.forEach((skin, index) => {
        const weaponEmoji = getWeaponEmoji(skin.weapon);
        const skinEmbed = new EmbedBuilder()
          .setTitle(`${weaponEmoji} ${skin.weapon}`)
          .setDescription(`**${skin.skinName}**`)
          .setImage(skin.skinIcon)
          .setColor(0x9966ff);
        
        embeds.push(skinEmbed);
      });
      
      console.log(`[INVENTORY] Created ${embeds.length} embeds (${skinsWithImages.length} with images)`);

      await interaction.editReply({ embeds: embeds.slice(0, 10) });
      
    } catch (err) {
      console.error(`[INVENTORY] Error:`, err);
      await interaction.editReply(`❌ Failed to fetch inventory: ${err.message}`);
    }
  }

  if (interaction.commandName === "matches") {
    console.log(`[MATCHES] User ${interaction.user.tag} (${interaction.user.id}) checking match history`);
    
    let auth = userDB.getUser(interaction.user.id);
    if (!auth) {
      await interaction.reply("❌ You must `/link` your account first. Use `/login` to get started.");
      return;
    }

    if (userDB.isTokenExpired(auth)) {
      const nonce = Math.random().toString(36).slice(2);
      const loginUrl = `https://auth.riotgames.com/authorize?client_id=play-valorant-web-prod&redirect_uri=https%3A%2F%2Fplayvalorant.com%2Fopt_in&response_type=token%20id_token&scope=account%20openid&nonce=${nonce}`;
      await interaction.reply({ content: `⚠️ Your Riot login expired. Relink here:\n${loginUrl}\nThen run \`/link <full-redirect-url>\`.`, ephemeral: true });
      return;
    }

    const count = interaction.options.getInteger('count') || 10;
    await interaction.deferReply({ ephemeral: true });

    try {
      const matchData = await fetchMatchHistory({ ...auth, count });
      const matches = matchData.History || [];
      
      if (matches.length === 0) {
        await interaction.editReply("❌ No match history found.");
        return;
      }

      const embed = new EmbedBuilder()
        .setTitle("🎮 Recent Matches")
        .setDescription(`**${auth.riotId}** • Last ${matches.length} matches`)
        .setColor(0x0099ff)
        .setTimestamp()
        .setFooter({ text: `Region: ${auth.region.toUpperCase()}` });

      const matchList = matches.slice(0, 15).map((match, index) => {
        const date = new Date(match.GameStartTime);
        const team = match.TeamID ? 
          (match.TeamID === "Blue" ? "🔵 Blue" : match.TeamID === "Red" ? "🔴 Red" : `⚪ ${match.TeamID}`) : 
          "";
        const queueType = match.QueueID === "competitive" ? "🏆 Comp" : 
                         match.QueueID === "unrated" ? "📊 Unrated" : 
                         match.QueueID === "deathmatch" ? "💀 DM" : 
                         match.QueueID === "spikerush" ? "⚡ Spike Rush" :
                         match.QueueID === "swiftplay" ? "⚡ Swift" :
                         match.QueueID === "escalation" ? "🔄 Escalation" :
                         match.QueueID === "replication" ? "👥 Replication" :
                         `🎮 ${match.QueueID || 'Unknown'}`;
        
        const matchId = match.MatchID ? `\`${match.MatchID.substring(0, 8)}\`` : "";
        
        return `${index + 1}. ${team ? team + " " : ""}${queueType} ${matchId} • <t:${Math.floor(date.getTime() / 1000)}:R>`;
      }).join('\n');

      embed.addFields({ name: "Match History", value: matchList || "No matches found", inline: false });

      await interaction.editReply({ embeds: [embed] });
      
    } catch (err) {
      console.error(`[MATCHES] Error:`, err);
      await interaction.editReply(`❌ Failed to fetch match history: ${err.message}`);
    }
  }

  if (interaction.commandName === "shop") {
    console.log(`[SHOP] User ${interaction.user.tag} (${interaction.user.id}) requested shop`);
    
    let auth = userDB.getUser(interaction.user.id);
    if (!auth) {
      console.log(`[SHOP] User ${interaction.user.id} not authenticated`);
      await interaction.reply("❌ You must `/link` your account first. Use `/login` to get started.");
      return;
    }

    if (userDB.isTokenExpired(auth)) {
      const nonce = Math.random().toString(36).slice(2);
      const loginUrl = `https://auth.riotgames.com/authorize?client_id=play-valorant-web-prod&redirect_uri=https%3A%2F%2Fplayvalorant.com%2Fopt_in&response_type=token%20id_token&scope=account%20openid&nonce=${nonce}`;
      await interaction.reply({ content: `⚠️ Your Riot login expired. Relink here:\n${loginUrl}\nThen run \`/link <full-redirect-url>\`.`, ephemeral: true });
      return;
    }

    console.log(`[SHOP] User auth found - Region: ${auth.region}, PUUID: ${auth.puuid}`);

    await interaction.deferReply();

    const mLeft = minutesLeft(auth.accessToken);
    if (mLeft > 0 && mLeft <= 10) {
      await interaction.followUp({ content: `Heads up: your Riot login expires in ~${mLeft} min. Use **/login** then **/link** to avoid interruptions.`, ephemeral: true });
    }

    try {
      console.log(`[SHOP] Fetching shop data...`);
      
      const store = await withRiotRetry(
        auth,
        ({ accessToken, entitlementsToken }) => fetchStorefront({
          region: auth.region,
          puuid: auth.puuid,
          accessToken,
          entitlementsToken
        }),
        async () => {
          const nonce = Math.random().toString(36).slice(2);
          const loginUrl = `https://auth.riotgames.com/authorize?client_id=play-valorant-web-prod&redirect_uri=https%3A%2F%2Fplayvalorant.com%2Fopt_in&response_type=token%20id_token&scope=account%20openid&nonce=${nonce}`;
          await interaction.editReply(`⚠️ Your Riot login expired. Relink here:\n${loginUrl}\nThen run \`/link <full-redirect-url>\`.`);
        }
      );

      console.log(`[SHOP] Data received`);
      const offers = store.SkinsPanelLayout?.SingleItemOffers || [];
      const timeLeft = store.SkinsPanelLayout?.SingleItemOffersRemainingDurationInSeconds || 0;
      
      const bundle = store.FeaturedBundle?.Bundle;
      const bundleTimeLeft = store.FeaturedBundle?.BundleRemainingDurationInSeconds || 0;
      
      console.log(`[SHOP] Found ${offers.length} skin offers and ${bundle ? '1 bundle' : 'no bundle'}`);

      if (!offers.length && !bundle) {
        await interaction.editReply("❌ No shop offers or bundles found. The shop may be rotating or there was an error.");
        return;
      }

      const replies = [];


             const mainEmbed = new EmbedBuilder()
         .setTitle("🛒 VALORANT Store")
         .setDescription([
           `**Account:** ${auth.riotId}`,
           `**Region:** ${auth.region.toUpperCase()}`,
           `\n**Daily Shop:** ${offers.length} offers • Time left: ${formatTime(timeLeft)}`,
           `**Featured Bundle:** ${bundle ? `${bundle.Items?.length || 0} items • ${formatTime(bundleTimeLeft)}` : 'None available'}`
         ].join("\n"))
         .setColor(0xff4554)
         .setTimestamp()
         .setFooter({ text: "Daily store refreshes every 24 hours" });

      replies.push({ embeds: [mainEmbed] });

      if (offers.length > 0) {
        const priceMap = buildPriceMap(store);
        const skinDetails = await resolveOffers(offers);

        const watchlist = userDB.getWatchlist(interaction.user.id);
        const matchedSkins = [];
        
        if (watchlist.length > 0) {
          console.log(`[WATCHLIST] Checking ${skinDetails.length} skins against ${watchlist.length} watched skins`);
          
          skinDetails.forEach(skinData => {
            const price = priceMap.get(skinData.levelUuid) || "???";
            if (checkWatchlistMatch(skinData.name, watchlist)) {
              matchedSkins.push({
                name: skinData.name,
                weapon: skinData.weapon,
                price: price
              });
              console.log(`[WATCHLIST] MATCH FOUND: ${skinData.name} matches watchlist!`);
            }
          });

          if (matchedSkins.length > 0) {
            await sendWatchlistAlert(interaction.user.id, matchedSkins);

            mainEmbed.setDescription([
              `**Account:** ${auth.riotId}`,
              `**Region:** ${auth.region.toUpperCase()}`,
              `\n🚨 **WATCHLIST ALERT!** ${matchedSkins.length} watched skin${matchedSkins.length > 1 ? 's' : ''} found! Check your DMs!`,
              `\n**Daily Shop:** ${offers.length} offers • Time left: ${formatTime(timeLeft)}`,
              `**Featured Bundle:** ${bundle ? `${bundle.Items?.length || 0} items • ${formatTime(bundleTimeLeft)}` : 'None available'}`
            ].join("\n"));
          }
        }

        for (let i = 0; i < skinDetails.length; i++) {
          const skinData = skinDetails[i];
          const price = priceMap.get(skinData.levelUuid) || "???";
          
          console.log(`[SHOP] Creating embed for ${skinData.name} (${price} VP)`);

          const isWatched = checkWatchlistMatch(skinData.name, watchlist);

          const { embeds } = createSkinEmbed({
            skinData,
            price,
            offerIndex: i + 1,
            totalOffers: skinDetails.length,
            isWatched
          });

          replies.push({ embeds });
        }
      }


      if (bundle && bundle.Items) {
        console.log(`[SHOP] Processing featured bundle with ${bundle.Items.length} items`);
        
        const bundleItems = await resolveBundleItems(bundle.Items);
        
                 const bundleEmbed = new EmbedBuilder()
           .setTitle("🎁 Featured Bundle")
           .setDescription([
             `**${bundleItems.length} Items** • Time left: ${formatTime(bundleTimeLeft)}`,
             `\n${bundleItems.map(item => `▪️ **${item.name}** (${item.type}) - ${item.price} VP`).join("\n")}`
           ].join("\n"))
           .setColor(0x9966ff)
           .setTimestamp()
           .setFooter({ text: "Featured Bundle • Limited Time" });

        if (bundleItems[0]?.icon) {
          bundleEmbed.setThumbnail(bundleItems[0].icon);
        }

        replies.push({ embeds: [bundleEmbed] });
      }

      console.log(`[SHOP] Sending ${replies.length} messages to user`);
      
      await interaction.editReply(replies[0]);
      
      for (let i = 1; i < replies.length; i++) {
        await interaction.followUp({ ...replies[i], ephemeral: false });
      }
      
    } catch (err) {
      console.error(`[SHOP] Error:`, err);
      await interaction.editReply(`❌ Failed to fetch shop: ${err.message}`);
    }
  }

  if (interaction.commandName === "agents") {
    console.log(`[AGENTS] User ${interaction.user.tag} (${interaction.user.id}) requested agent info`);
    
    const searchName = interaction.options.getString("name");
    
    if (searchName) {

      const agent = Array.from(dataMaps.characters.values()).find(char => 
        char.name.toLowerCase().includes(searchName.toLowerCase())
      );
      
      if (agent) {
        const embed = new EmbedBuilder()
          .setTitle(`🎭 Agent: ${agent.name}`)
          .setDescription(`**Agent ID:** \`${agent.id}\`\n**Asset Name:** \`${agent.assetName}\``)
          .setColor(0x00ff88)
          .setTimestamp()
          .setFooter({ text: "Valorant Agent Database" });

        await interaction.reply({ embeds: [embed], ephemeral: true });
      } else {
        await interaction.reply({ content: `❌ Agent "${searchName}" not found.`, ephemeral: true });
      }
    } else {

      const agents = Array.from(dataMaps.characters.values()).slice(0, 20);
      const agentList = agents.map(agent => `• **${agent.name}**`).join('\n');
      
      const embed = new EmbedBuilder()
        .setTitle("🎭 Valorant Agents")
        .setDescription(`**Total Agents:** ${dataMaps.characters.size}\n\n**Available Agents:**\n${agentList}`)
        .setColor(0x00ff88)
        .setTimestamp()
        .setFooter({ text: `Showing first ${agents.length} agents • Use /agents name:<agent> for details` });

      await interaction.reply({ embeds: [embed], ephemeral: true });
    }
  }

  if (interaction.commandName === "maps") {
    console.log(`[MAPS] User ${interaction.user.tag} (${interaction.user.id}) requested map info`);
    
    const searchName = interaction.options.getString("name");
    
    if (searchName) {

      const map = Array.from(dataMaps.mapsByID.values()).find(m => 
        m.name.toLowerCase().includes(searchName.toLowerCase())
      );
      
      if (map) {
        const embed = new EmbedBuilder()
          .setTitle(`🗺️ Map: ${map.name}`)
          .setDescription(`**Map ID:** \`${map.id}\`\n**Asset Name:** \`${map.assetName}\``)
          .setColor(0xff6b35)
          .setTimestamp()
          .setFooter({ text: "Valorant Map Database" });

        await interaction.reply({ embeds: [embed], ephemeral: true });
      } else {
        await interaction.reply({ content: `❌ Map "${searchName}" not found.`, ephemeral: true });
      }
    } else {

      const maps = Array.from(dataMaps.mapsByID.values()).filter(m => 
        !m.name.toLowerCase().includes("range") && 
        !m.name.toLowerCase().includes("null")
      ).slice(0, 15);
      const mapList = maps.map(map => `• **${map.name}**`).join('\n');
      
      const embed = new EmbedBuilder()
        .setTitle("🗺️ Valorant Maps")
        .setDescription(`**Available Maps:**\n${mapList}`)
        .setColor(0xff6b35)
        .setTimestamp()
        .setFooter({ text: `Use /maps name:<map> for details` });

      await interaction.reply({ embeds: [embed], ephemeral: true });
    }
  }

  if (interaction.commandName === "watchlist") {
    const subcommand = interaction.options.getSubcommand();
    console.log(`[WATCHLIST] User ${interaction.user.tag} (${interaction.user.id}) using ${subcommand} subcommand`);

    const userData = userDB.getUser(interaction.user.id);
    if (!userData && subcommand !== "preset") {
      await interaction.reply({ content: "❌ You must `/link` your account first. Use `/login` to get started.", ephemeral: true });
      return;
    }

    if (subcommand === "add") {
      const skinName = interaction.options.getString("skin");
      const added = userDB.addToWatchlist(interaction.user.id, skinName);
      
      if (added) {
        const embed = new EmbedBuilder()
          .setTitle("✅ Skin Added to Watchlist")
          .setDescription(`**${skinName}** has been added to your watchlist.\n\nYou'll receive a DM when this skin appears in your daily shop!`)
          .setColor(0x00ff00)
          .setTimestamp();
        
        await interaction.reply({ embeds: [embed], ephemeral: true });
      } else {
        await interaction.reply({ content: `❌ **${skinName}** is already in your watchlist or you don't have a linked account.`, ephemeral: true });
      }
    }

    else if (subcommand === "remove") {
      const skinName = interaction.options.getString("skin");
      const removed = userDB.removeFromWatchlist(interaction.user.id, skinName);
      
      if (removed) {
        const embed = new EmbedBuilder()
          .setTitle("🗑️ Skin Removed from Watchlist")
          .setDescription(`**${skinName}** has been removed from your watchlist.`)
          .setColor(0xff6b35)
          .setTimestamp();
        
        await interaction.reply({ embeds: [embed], ephemeral: true });
      } else {
        await interaction.reply({ content: `❌ **${skinName}** was not found in your watchlist.`, ephemeral: true });
      }
    }

    else if (subcommand === "list") {
      const watchlist = userDB.getWatchlist(interaction.user.id);
      
      if (watchlist.length === 0) {
        const embed = new EmbedBuilder()
          .setTitle("📝 Your Watchlist")
          .setDescription("Your watchlist is empty.\n\nUse `/watchlist add <skin-name>` to add skins or `/watchlist preset popular_vandals` to add popular Vandal skins!")
          .setColor(0x808080)
          .setTimestamp();
        
        await interaction.reply({ embeds: [embed], ephemeral: true });
      } else {
        const embed = new EmbedBuilder()
          .setTitle("📝 Your Watchlist")
          .setDescription(`**${watchlist.length} skins being watched:**\n\n${watchlist.map((skin, i) => `${i + 1}. **${skin}**`).join('\n')}`)
          .setColor(0x00ff88)
          .setTimestamp()
          .setFooter({ text: "You'll get a DM when any of these appear in your shop!" });
        
        await interaction.reply({ embeds: [embed], ephemeral: true });
      }
    }

    else if (subcommand === "preset") {
      const presetType = interaction.options.getString("preset");
      
      if (presetType === "popular_vandals") {
        const vandalSkins = [
          "Kuronami Vandal",
          "Prelude to Chaos Vandal", 
          "Reaver Vandal",
          "Gaia's Vengeance Vandal",
          "ChronoVoid Vandal",
          "Forsaken Vandal",
          "RGX 11Z Pro Vandal",
          "Oni Vandal",
          "ElderFlame Vandal"
        ];
        
        if (!userData) {
          const newUserData = { watchlist: vandalSkins };
          userDB.setUser(interaction.user.id, newUserData);
        } else {
          let addedCount = 0;
          vandalSkins.forEach(skin => {
            if (userDB.addToWatchlist(interaction.user.id, skin)) {
              addedCount++;
            }
          });
        }
        
        const embed = new EmbedBuilder()
          .setTitle("🔥 Popular Vandals Added!")
          .setDescription(`**${vandalSkins.length} popular Vandal skins** have been added to your watchlist:\n\n${vandalSkins.map(skin => `• **${skin}**`).join('\n')}\n\n*You'll receive a DM when any of these appear in your daily shop!*`)
          .setColor(0xff4554)
          .setTimestamp()
          .setFooter({ text: "Note: You still need to /link your account to check your shop!" });
        
        await interaction.reply({ embeds: [embed], ephemeral: true });
      }
      
      else if (presetType === "popular_phantoms") {
        const phantomSkins = [
          "Oni Phantom",
          "Reaver Phantom", 
          "Radiant Entertainment System Phantom",
          "Protocol 781-A Phantom",
          "Spectrum Phantom",
          "BlastX Phantom",
          "Glitchpop 2.0 Phantom",
          "Singularity Phantom",
          "RGX 11Z Pro Phantom",
          "Mystbloom Phantom"
        ];
        
        if (!userData) {
          const newUserData = { watchlist: phantomSkins };
          userDB.setUser(interaction.user.id, newUserData);
        } else {
          let addedCount = 0;
          phantomSkins.forEach(skin => {
            if (userDB.addToWatchlist(interaction.user.id, skin)) {
              addedCount++;
            }
          });
        }
        
        const embed = new EmbedBuilder()
          .setTitle("👻 Popular Phantoms Added!")
          .setDescription(`**${phantomSkins.length} popular Phantom skins** have been added to your watchlist:\n\n${phantomSkins.map(skin => `• **${skin}**`).join('\n')}\n\n*You'll receive a DM when any of these appear in your daily shop!*`)
          .setColor(0x9966ff)
          .setTimestamp()
          .setFooter({ text: "Note: You still need to /link your account to check your shop!" });
        
        await interaction.reply({ embeds: [embed], ephemeral: true });
      }
      
      else if (presetType === "all_popular") {
        const vandalSkins = [
          "Kuronami Vandal",
          "Prelude to Chaos Vandal", 
          "Reaver Vandal",
          "Gaia's Vengeance Vandal",
          "ChronoVoid Vandal",
          "Forsaken Vandal",
          "RGX 11Z Pro Vandal",
          "Oni Vandal",
          "ElderFlame Vandal"
        ];
        
        const phantomSkins = [
          "Oni Phantom",
          "Reaver Phantom", 
          "Radiant Entertainment System Phantom",
          "Protocol 781-A Phantom",
          "Spectrum Phantom",
          "BlastX Phantom",
          "Glitchpop 2.0 Phantom",
          "Singularity Phantom",
          "RGX 11Z Pro Phantom",
          "Mystbloom Phantom"
        ];
        
        const allSkins = [...vandalSkins, ...phantomSkins];
        
        if (!userData) {
          const newUserData = { watchlist: allSkins };
          userDB.setUser(interaction.user.id, newUserData);
        } else {
          let addedCount = 0;
          allSkins.forEach(skin => {
            if (userDB.addToWatchlist(interaction.user.id, skin)) {
              addedCount++;
            }
          });
        }
        
        const embed = new EmbedBuilder()
          .setTitle("🔥 All Popular Skins Added!")
          .setDescription(`**${allSkins.length} popular skins** have been added to your watchlist:\n\n**Vandals:**\n${vandalSkins.map(skin => `• **${skin}**`).join('\n')}\n\n**Phantoms:**\n${phantomSkins.map(skin => `• **${skin}**`).join('\n')}\n\n*You'll receive a DM when any of these appear in your daily shop!*`)
          .setColor(0x00ffff)
          .setTimestamp()
          .setFooter({ text: "Note: You still need to /link your account to check your shop!" });
        
        await interaction.reply({ embeds: [embed], ephemeral: true });
      }
      
      else if (presetType === "clear_all") {
        if (userData && userData.watchlist) {
          userData.watchlist = [];
          userDB.setUser(interaction.user.id, userData);
          
          const embed = new EmbedBuilder()
            .setTitle("🗑️ Watchlist Cleared")
            .setDescription("All skins have been removed from your watchlist.")
            .setColor(0xff6b35)
            .setTimestamp();
          
          await interaction.reply({ embeds: [embed], ephemeral: true });
        } else {
          await interaction.reply({ content: "❌ Your watchlist is already empty.", ephemeral: true });
        }
      }
    }
  }
});

client.login(DISCORD_TOKEN);
