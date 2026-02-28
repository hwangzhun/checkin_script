/*
 * @Author: Hwangzhun
 * @Date: 2025-03-08
 * @Description: PT 站点自动签到脚本 (Node.js v2.4 - 定制化输出格式)
 * @Env: 需要安装依赖 axios, cheerio, https-proxy-agent
 */

const axios = require('axios');
const cheerio = require('cheerio');
const { HttpsProxyAgent } = require('https-proxy-agent');
const { sendNotify } = require('./sendNotify');

// --- 环境变量配置 ---
const PT_SITES = process.env.PT_SITES;
const PT_PROXY = process.env.PT_PROXY;
const MAX_RETRIES = parseInt(process.env.PT_MAX_RETRIES || 3);
const RETRY_INTERVAL = parseInt(process.env.PT_RETRY_INTERVAL || 10) * 1000;

const httpsAgent = new (require('https').Agent)({ rejectUnauthorized: false });

/**
 * 辅助工具：提取 NexusPHP 风格的数据 (裸露文本提取)
 */
function extractByRegex(html, className) {
    const regex = new RegExp(`class=['"]${className}['"][^>]*>.*?<\\/font>([^<]+)`, "i");
    const match = html.match(regex);
    return (match && match[1]) ? match[1].trim() : "N/A";
}

function parseNumber(text) {
    if (!text) return "N/A";
    const match = text.match(/[\d,]+\.?\d*/);
    return match ? match[0].replace(/,/g, '') : "0";
}

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

async function signOneSite(site) {
    const { name, url, cookie } = site;
    const proxyUrl = site.proxy || PT_PROXY;
    
    const config = {
        headers: {
            "Cookie": cookie,
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36",
            "Referer": url,
            "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8"
        },
        timeout: 30000,
        httpsAgent: proxyUrl ? new HttpsProxyAgent(proxyUrl) : httpsAgent
    };

    console.log(`🚀 开始处理: ${name}`);

    for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
        try {
            const response = await axios.get(url, config);
            const html = response.data;
            const $ = cheerio.load(html);

            // --- 1. 用户名 ---
            let username = $('a[class*="User_Name"] b').text() || $('a[class*="User_Name"]').text();
            if (!username) username = "N/A";

            // --- 2. 核心数据 ---
            const ratio = parseNumber(extractByRegex(html, 'color_ratio'));
            const upload = extractByRegex(html, 'color_uploaded');
            const download = extractByRegex(html, 'color_downloaded');

            // --- 3. 魔力值 ---
            let bonus = "N/A";
            const bonusMatch = html.match(/href=['"]mybonus\.php['"][^>]*>.*?<\/a>.*?:?(\s*[\d,]+\.?\d*)/i);
            if (bonusMatch && bonusMatch[1]) {
                bonus = parseNumber(bonusMatch[1]);
            } else {
                bonus = parseNumber(extractByRegex(html, 'color_bonus'));
            }

            // --- 4. 签到状态解析 (定制格式化) ---
            let msgStat = "";
            
            // 策略 A: 检查导航栏上的 attendance.php 链接文本 (针对 HDTime 等)
            const headerSignNode = $('a[href*="attendance.php"]');
            const headerSignText = headerSignNode.text(); 
            
            if (headerSignText.includes("签到已得") || headerSignText.includes("簽到已得")) {
                const gain = headerSignText.match(/(\d+)/); 
                // 格式：已签到 | 本次获得魔力 30
                msgStat = `已签到 | 本次获得魔力 ${gain ? gain[1] : "?"}`;
            } 
            else if (headerSignText.includes("已签到") || headerSignText.includes("已簽到")) {
                 msgStat = "已签到 (无明细)";
            }
            else {
                // 策略 B: 检查是否包含 "重复/已经" 关键词
                const isSigned = ["已经签到", "已經簽到", "重复签到", "重複簽到", "Duplicate"].some(key => html.includes(key));
                
                if (isSigned) {
                    msgStat = "重复/已签到";
                } else {
                    // 策略 C: 寻找“签到成功”大表格 (td.text) - 针对 DiscFan 等
                    const textNode = $('td.text');
                    const bTags = textNode.find('b');
                    
                    if (bTags.length >= 3) {
                        const count = bTags.eq(0).text().trim();
                        const streak = bTags.eq(1).text().trim();
                        const gain = bTags.eq(2).text().trim();
                        
                        if (!isNaN(parseInt(count))) {
                            // 🌟 定制格式核心修改点 🌟
                            msgStat = `签到第${count}次|连续签到${streak}天| 本次获得魔力 ${gain}`;
                        } else {
                             msgStat = "解析异常(格式变化)";
                        }
                    } else {
                        // 策略 D: 模糊正则匹配 (Last Resort)
                        const fullText = textNode.text();
                        const countMatch = fullText.match(/第\s*(\d+)\s*次/);
                        const gainMatch = fullText.match(/[获獲得]{1,2}.{0,10}(\d+)/);
                        
                        if (countMatch && gainMatch) {
                            msgStat = `签到第${countMatch[1]}次| 本次获得魔力 ${gainMatch[1]}`;
                        } else {
                            msgStat = (bonus !== "N/A" && bonus !== "0") ? "数据正常(未见签到框)" : "需检查";
                        }
                    }
                }
            }

            // 🌟 最终拼接格式修改 (去掉了 '状态: ' 前缀) 🌟
            const log = `✅ ${name} | 用户: ${username} | 魔力: ${bonus} | ⬆️: ${upload} | ⬇️: ${download} | ${msgStat}`;
            console.log(log);
            return log;

        } catch (error) {
            const errMsg = error.response ? `HTTP ${error.response.status}` : error.message;
            if (attempt < MAX_RETRIES) {
                console.log(`⚠️ ${name} 失败 (${attempt}/${MAX_RETRIES}): ${errMsg}，等待重试...`);
                await sleep(RETRY_INTERVAL);
            } else {
                const failLog = `❌ ${name} 最终失败: ${errMsg}`;
                console.log(failLog);
                return failLog;
            }
        }
    }
}

async function main() {
    let sites = [];
    try {
        if (!PT_SITES) throw new Error("环境变量 PT_SITES 未设置");
        const jsonStr = PT_SITES.trim().startsWith('[') && PT_SITES.includes("'") 
            ? PT_SITES.replace(/'/g, '"') 
            : PT_SITES;
        sites = JSON.parse(jsonStr);
    } catch (e) {
        console.error(`❌ JSON 配置解析失败: ${e.message}`);
        return;
    }

    console.log(`\n📋 开始执行，共 ${sites.length} 个站点\n`);
    const results = await Promise.all(sites.map(site => signOneSite(site)));

    const content = results.join('\n');
    await sendNotify("PT 自动签到报告", content);
    console.log("\n🎉 所有任务处理完成");
}

main();