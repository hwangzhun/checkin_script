/*
 * 脚本名称: Tanma 平台自动签到 [双接口完整版]
 * 环境变量: PXN_BODY
 * 变量格式: 填入完整的 JSON Body 内容
 * 依赖: axios
 * 说明: 先调用 /sign 签到，再调用 /sign/info 获取天数和排名
 */

const axios = require('axios');
const notify = require('./sendNotify'); // 如需开启通知请取消注释

// 获取环境变量
const bodyVal = process.env.PXN_BODY;

// 通用请求头
const COMMON_HEADERS = {
    'Host': 'h5.tanma.tech',
    'Connection': 'keep-alive',
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36 NetType/WIFI MicroMessenger/7.0.20.1781(0x6700143B) WindowsWechat(0x63090a13) UnifiedPCWindowsWechat(0xf254162e) XWEB/18151 Flue',
    'Content-Type': 'application/json;charset=UTF-8',
    'Origin': 'https://h5.tanma.tech',
    'Referer': 'https://h5.tanma.tech/',
    'Accept': 'application/json, text/plain, */*',
    'Accept-Language': 'zh-CN,zh;q=0.9'
};

async function run() {
    if (!bodyVal) {
        console.log("❌ 错误：未找到环境变量 PXN_BODY");
        return;
    }

    const accountList = bodyVal.split('@').filter(item => item);
    console.log(`📝 检测到 ${accountList.length} 个账号配置\n`);

    let notifyMsg = "";

    for (let i = 0; i < accountList.length; i++) {
        console.log(`--- 正在处理第 ${i + 1} 个账号 ---`);
        
        let requestData;
        try {
            requestData = JSON.parse(accountList[i].trim());
        } catch (e) {
            console.log(`❌ JSON 格式错误: ${e.message}`);
            continue;
        }

        // 1. 执行签到
        const signResult = await doSignAction(requestData);
        
        // 2. 只有当签到接口正常（成功或已签到），才去查详情
        if (signResult) {
            // 延时 1 秒，等待服务器数据更新
            await new Promise(r => setTimeout(r, 1000));
            const infoMsg = await getSignInfo(requestData);
            notifyMsg += `账号${i + 1}: ${infoMsg}\n`;
        }

        console.log(`--- 第 ${i + 1} 个账号处理完毕 ---\n`);
        await new Promise(r => setTimeout(r, 3000));
    }

    if (notifyMsg) await notify.sendNotify("PXN 平台 探马签到反馈", notifyMsg);
}

// 动作：执行签到
async function doSignAction(data) {
    const url = "https://h5.tanma.tech/massignServer/client/sign";
    try {
        const response = await axios.post(url, data, { headers: COMMON_HEADERS });
        const resData = response.data;
        
        if (resData.code === 0) {
            if (resData.data && resData.data.signCode === 1) {
                console.log(`✅ 签到动作成功！`);
                return true;
            } else {
                console.log(`✅ 请求成功 (可能今日已签到)`);
                return true;
            }
        } else {
            console.log(`⚠️ 签到失败: ${resData.message}`);
            return false;
        }
    } catch (e) {
        console.log(`❌ 签到请求出错: ${e.message}`);
        return false;
    }
}

// 动作：查询详情
async function getSignInfo(data) {
    const url = "https://h5.tanma.tech/massignServer/client/sign/info";
    try {
        const response = await axios.post(url, data, { headers: COMMON_HEADERS });
        const resData = response.data;

        if (resData.code === 0 && resData.data) {
            const info = resData.data;
            const userName = info.name || "未知用户";
            const totalDays = info.days;
            const rank = info.continuityRanking; // 连续签到排名
            const signalScores = info.signalScores; // 本次大概率获得的积分
            
            // 提取第一条规则说明
            const ruleText = (info.signAwards && info.signAwards.length > 0) 
                             ? info.signAwards[0].ruleName 
                             : "无规则说明";

            const logText = `累计打卡 ${totalDays} 天 | 排名 ${rank} | 预计获 ${signalScores} 积分 (${ruleText})`;
            console.log(`📊 ${logText}`);
            return logText;
        } else {
            console.log(`⚠️ 查询详情失败: ${JSON.stringify(resData)}`);
            return "查询失败";
        }
    } catch (e) {
        console.log(`❌ 查询请求出错: ${e.message}`);
        return "查询出错";
    }
}

run();