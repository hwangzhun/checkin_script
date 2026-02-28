/*
 * 脚本名称: Xyookj 自动签到 (POST模拟版)
 * 环境变量: MOZA_WEB_URL
 * 变量格式: 填入完整的链接 (http开头)
 * 依赖: axios
 */

const axios = require('axios');
const notify = require('./sendNotify'); // 如需通知请取消注释

// 获取环境变量
const urlVal = process.env.MOZA_WEB_URL;

async function run() {
    if (!urlVal) {
        console.log("❌ 错误：未找到环境变量 MOZA_WEB_URL");
        return;
    }

    const urlList = urlVal.split(/[\n@]/).filter(item => item);
    console.log(`📝 检测到 ${urlList.length} 个账号链接\n`);

    let msg = "";

    for (let i = 0; i < urlList.length; i++) {
        console.log(`--- 开始处理第 ${i + 1} 个账号 ---`);
        const currentUrl = urlList[i].trim();
        
        // 1. 执行日常签到
        const signRes = await doAction(currentUrl, 'sign');
        msg += `账号${i + 1}签到: ${signRes}\n`;

        // 2. 尝试领取新人积分 (顺手试一下)
        // const newPointRes = await doAction(currentUrl, 'new_point');
        // if(newPointRes.includes("成功")) console.log(`🎁 新人积分: ${newPointRes}`);

        console.log(`--- 第 ${i + 1} 个账号处理完毕 ---\n`);
        await new Promise(r => setTimeout(r, 3000));
    }
    
    await notify.sendNotify("Moza 平台 Xyookj 网页签到结果", msg);
}

async function doAction(targetUrl, actionType) {
    // 根据 HTML 源码构建 Form Data
    // actionType 传入 'sign' 是签到，传入 'new_point' 是领新人分
    const params = new URLSearchParams();
    params.append(actionType, actionType); // sign=sign OR new_point=new_point
    params.append('is_ajax', 'true');

    const headers = {
        'Host': 'www.xyookj.com',
        'Connection': 'keep-alive',
        'Accept': 'application/json, text/javascript, */*; q=0.01',
        'X-Requested-With': 'XMLHttpRequest', // 关键头，告诉服务器这是AJAX
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36 NetType/WIFI MicroMessenger/7.0.20.1781(0x6700143B) WindowsWechat(0x63090a13) UnifiedPCWindowsWechat(0xf254162e) XWEB/18151 Flue',
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        'Origin': 'http://www.xyookj.com',
        'Referer': targetUrl,
        'Accept-Language': 'zh-CN,zh;q=0.9'
    };

    try {
        const response = await axios.post(targetUrl, params, { headers: headers });
        const data = response.data;

        // 打印原始返回方便调试
        // console.log(`🔍 原始返回: ${JSON.stringify(data)}`);

        if (data.type === 'success') {
            // 解析返回的积分数据
            const added = data.redirect && data.redirect.add ? data.redirect.add : "";
            const total = data.redirect && data.redirect.total ? data.redirect.total : "";
            const days = data.redirect && data.redirect.lianxu ? data.redirect.lianxu : "";
            
            console.log(`✅ ${data.message} (新增+${added}, 总分:${total}, 连签:${days}天)`);
            return `成功 (+${added}分)`;
        } else {
            console.log(`⚠️ 操作反馈: ${data.message}`);
            return data.message;
        }

    } catch (error) {
        console.log(`❌ 请求失败: ${error.message}`);
        return "网络错误";
    }
}

run();