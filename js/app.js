// 全局变量
var currentUser = null;//{ id: 1, name: nickname, email: null }
var currentNickname = null;
let currentID = Math.random().toString(36).substring(2, 15);
var clientId = `mqtt_${currentID}`; // 生成唯一客户端ID
var senderId = `uid_${currentID}`; // 生成唯一发送者ID
var onlineUsers = []; // 在线用户列表
// console.log('[clientId]', clientId);
// DOM
const messagesContainer = document.getElementById('messagesContainer');
const messageInput = document.getElementById('messageInput');
const sendButton = document.getElementById('sendButton');
const statusDot = document.getElementById('statusDot');
const statusText = document.getElementById('statusText');
const notification = document.getElementById('notification');

const nicknameModal = document.getElementById('nicknameModal');
const nicknameInput = document.getElementById('nicknameInput');
const setNicknameButton = document.getElementById('setNicknameButton');
const inputTips = document.getElementById('inputTips');
const chatInfo = document.getElementById('chatInfo');
const nickName = document.getElementById('nickName');
const userColor = document.getElementById('userColor');
const chatSetting = document.getElementById('chatSetting');
const infoModal = document.getElementById('infoModal');
const infoClose = document.getElementById('infoClose');

// ========================= 1.数据库连接 ========================
// 初始化Supabase客户端
const DB_CONFIG = {
	URL: 'https://kdhlsnutrvlcxpnptjfp.supabase.co',
	KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImtkaGxzbnV0cnZsY3hwbnB0amZwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NDM5MTIyMDEsImV4cCI6MjA1OTQ4ODIwMX0.6l5fz2xUEZoOwxTAMCmbHGvlHun_TMj_GJN8D92LUHE'
}
const supabase = window.supabase.createClient(DB_CONFIG.URL, DB_CONFIG.KEY);

// ========================= 2.注册/匿名用户认证 ========================
// 1. 用户认证_匿名用户
async function signInAnonymous() {
	// 使用匿名用户
	const { data, error } = await supabase.auth.signInAnonymously()
	// console.log('[signInAnonymous]', data.user);
	if (error) {
		console.error('匿名登录失败:', error.message);
		return
	}
	// console.log('游客登录成功! 用户ID:', data.user.id);
	console.log('游客登录成功! ');
	// 将用户ID存储在状态/localStorage中
	// localStorage.setItem('guest_user_id', data.user.id)
	return data;
}

// 2. 用户认证——未使用
async function signIn(email, password) {
	// 使用注册用户
	const { user, error } = await supabase.auth.signIn({
		email,
		password
	});
	if (error) console.error('Login error:', error);
	return user;
}

// 3. 用户认证_登录用户——未使用
async function authenticateUser(email, password) {
	const { user, error } = await supabase.auth.signInWithPassword({
		email, password
	});

	if (error) {
		console.error('登录错误:', error.message);
		return null;
	}

	return user;
}

// ========================= 3.MQTT连接 ========================
function connectToMQTT() {
	// 遗嘱消息配置（用户离线时自动发送）
	const willMessage = {
		type: 'offline',
		userId: senderId,
		name: currentNickname,
		timestamp: new Date().toLocaleString()
	};
	console.log(willMessage);
	const options = {
		will: {
			topic: 'chat/user/status',
			payload: JSON.stringify(willMessage),
			qos: 1,
			retain: false
		}
	};
	//  连接MQTT代理
	// const client = mqtt.connect('wss://mqtt.eclipseprojects.io:443/mqtt'); // 失败用例
	// const client = mqtt.connect('ws://broker.emqx.io:8083/mqtt'); // 成功
	// const client = mqtt.connect('wss://broker.emqx.io:8084/mqtt'); // 成功
	// const client = mqtt.connect('ws://broker.hivemq.com:8000/mqtt'); // 成功
	const client = mqtt.connect('wss://broker.hivemq.com:8884/mqtt', options); // 成功
	const topic = 'chat/room/public';
	const statusTopic = 'chat/user/status';

	// 连接事件
	client.on('connect', () => {
		const tipMsg = '成功链接 MQTT 代理';
		console.log(tipMsg);//Connected to MQTT broker
		showNotification(tipMsg);
		statusDot.classList.add('connected');
		statusText.textContent = '已连接';
		// client.subscribe('chat/room/public');
		// 订阅聊天主题
		client.subscribe(topic, { qos: 1 }, (err) => {
			if (err) {
				console.error('订阅失败:', err.message);
			} else {
				console.log(`已订阅主题: ${topic}`);
			}
		});

		// 订阅用户状态主题
		client.subscribe(statusTopic, { qos: 1 }, (err) => {
			if (err) {
				console.error('状态订阅失败:', err.message);
			} else {
				console.log(`已订阅主题: ${statusTopic}`);
			}
		});

		// 发送上线通知
		const onlineMsg = {
			type: 'online',
			userId: senderId,
			name: currentNickname,
			timestamp: new Date().toLocaleString(),
			color: localStorage.getItem('bk_moyuchat_usercolor') || '#4361ee'//←这个是蓝色     	#4ade80    绿色
		};
		client.publish(statusTopic, JSON.stringify(onlineMsg));

		// +++ 新增：请求在线用户列表 +++
		const requestMsg = {
			type: 'request_online_list',
			userId: senderId
		};
		client.publish(statusTopic, JSON.stringify(requestMsg));


		// 启动心跳定时器
		setInterval(sendUserHeartbeat, 60000); // 每分钟一次
	});

	// 消息事件
	client.on('message', (topic, message) => {
		const msg = JSON.parse(message.toString());
		// 忽略来自同一客户端的消息（避免重复显示）
		if (topic === 'chat/room/public') {
			// 聊天消息处理
			if (msg.client_id === clientId) {
				return
			} else {
				// addMessageToChat(msg.sender, msg.text, msg.timestamp, false);
				addMessageToChat(msg);
				// 下发消息提示
				showNotification(`${msg.sender} 发送了一条消息`)
			};
		} else if (topic === 'chat/user/status') {
			// 用户状态消息处理
			switch (msg.type) {
				case 'online':
					handleUserOnline({
						id: msg.userId,
						name: msg.name,
						color: msg.color
					});
					break;
				case 'offline':
					handleUserOffline(msg.userId);
					break;
				case 'heartbeat':
					handleUserOnline({
						id: msg.userId,
						name: msg.name,
						lastSeen: msg.timestamp
					});
					break;
				// +++ 新增：处理在线用户列表请求 +++
				case 'request_online_list':
					if (msg.userId !== senderId) {
						// 响应请求：发送自己的在线状态
						const responseMsg = {
							type: 'online',
							userId: senderId,
							name: currentNickname,
							timestamp: new Date().toLocaleString(),
							color: localStorage.getItem('bk_moyuchat_usercolor') || '#4361ee'
						};
						client.publish(statusTopic, JSON.stringify(responseMsg));
					}
					break;
				// +++ 新增：处理用户列表响应 +++
				case 'online_list_response':
					if (msg.userId === senderId) {
						// 处理收到的用户列表
						msg.users.forEach(user => {
							if (user.userId !== senderId) {
								handleUserOnline({
									id: user.userId,
									name: user.name,
									color: user.color
								});
							}
						});
					}
					break;
			}
		}
	});

	// 连接断开事件
	client.on('disconnect', () => {
		console.log('MQTT连接已断开');
		statusDot.classList.remove('connected');
		statusText.textContent = '连接已断开';
	});

	// 重连事件
	client.on('reconnect', () => {
		console.log('正在重连MQTT...');
		statusDot.classList.remove('connected');
		statusText.textContent = '正在重连MQTT';
	});

	// 错误事件
	client.on('error', (err) => {
		console.error('MQTT错误:', err);
		statusDot.classList.remove('connected');
		statusText.textContent = '连接错误';
	});

	// 关闭事件
	client.on('close', () => {
		console.log('MQTT连接已关闭');
	});

	return client;
}

// ========================= 4.发送消息 ========================
function sendMessage() {
	const text = messageInput.value.trim();
	if (!text || !currentUser || !currentNickname) {
		console.error('sendMessage', '参数缺失');
		return
	};
	const timeString = new Date().toLocaleString();//.substring(0, 5);// 取xx:xx时分
	const message = {
		sender: currentNickname,
		sender_id: senderId,
		message: text,
		create_at: timeString,
		client_id: clientId
	};

	// 发布到MQTT
	client.publish('chat/room/public', JSON.stringify(message));
	// 在实际应用中，这里应该通过MQTT发送消息
	// 保存到Supabase
	saveMessageToSupabase(message);

	// 添加到页面
	addMessageToChat(message);
	messageInput.value = '';
}

// ========================= 5.保存到数据库 ========================
async function saveMessageToSupabase(message) {
	const { data, error } = await supabase
		.from('chat_message')
		.insert([{
			sender: message.sender,
			sender_id: message.sender_id,
			message: message.message,
			create_at: message.create_at,
			client_id: clientId
		}])
		.select();

	console.log(data);

	if (error) console.error('保存消息错误:', error);
}

// ========================= 6.获取历史消息 ========================
async function loadHistory() {
	const { data, error } = await supabase
		.from('chat_message')
		.select('*')
		.eq('isDeleted', false)
		.order('create_at', { ascending: false })
		.limit(50);
	// console.log('[loadHistory]消息查询：', data);
	if (error) {
		console.error('加载消息错误:', error);
		return;
	}
	// else {
	// 	data.reverse().forEach(msg => {
	// 		const isSent = msg.sender === '当前用户名';
	// 		// addMessageToChat(msg.sender, msg.text, formatTime(msg.timestamp), isSent);
	// 		addMessageToChat(msg);
	// 	});
	// 	console.log('[loadHistory]处理后', data);
	// }

	// 按时间顺序显示消息（最早的在前）
	data.reverse().forEach(msg => {
		addMessageToChat(msg);
	});
}

// ========================= 7.在线用户管理 ========================
// 更新用户列表显示
function renderUserList() {
	const userList = document.querySelector('.user_list');
	const infoList = document.querySelector('.info_contains .user_list');
	userList.innerHTML = '';
	infoList.innerHTML = '';

	// 过滤出在线用户
	const activeUsers = onlineUsers.filter(user => user.status === 'online');

	// 更新在线用户数量
	document.querySelector('.user_count').textContent = activeUsers.length;
	document.querySelector('.chat_num').textContent = activeUsers.length;

	// 渲染用户列表
	activeUsers.forEach(user => {
		const userItem = document.createElement('div');
		userItem.classList.add('user_item');

		userItem.innerHTML = `
            <div class="user_avatar" style="background-color: ${user.color || '#4361ee'}">
                ${user.name.charAt(0)}
            </div>
            <div class="user_info">
                <div class="user_name">${user.name}</div>
                <div class="user_status online">在线</div>
            </div>
        `;

		userList.appendChild(userItem);
	});


	// 渲染用户列表
	activeUsers.forEach(user => {
		const userItem = document.createElement('div');
		userItem.classList.add('user_item');

		userItem.innerHTML = `
            <div class="user_avatar" style="background-color: ${user.color || '#4361ee'}">
                ${user.name.charAt(0)}
            </div>
            <div class="user_info">
                <div class="user_name">${user.name}</div>
                <div class="user_status online">在线</div>
            </div>
        `;

		infoList.appendChild(userItem);
	});
}

// 处理用户上线
function handleUserOnline(userData) {
	const existingIndex = onlineUsers.findIndex(u => u.id === userData.id);

	if (existingIndex !== -1) {
		// 更新现有用户
		onlineUsers[existingIndex] = {
			...onlineUsers[existingIndex],
			...userData,
			lastSeen: new Date().toLocaleString(),
			status: 'online'
		};
	} else {
		// 添加新用户
		onlineUsers.push({
			...userData,
			lastSeen: new Date().toLocaleString(),
			status: 'online'
		});

		// 显示通知
		if (userData.id !== senderId) {
			showNotification(`${userData.name} 加入了聊天室`);
		}
	}

	renderUserList();
}

// 处理用户离线
function handleUserOffline(userId) {
	const userIndex = onlineUsers.findIndex(u => u.id === userId);

	if (userIndex !== -1) {
		const userName = onlineUsers[userIndex].name;
		onlineUsers[userIndex].status = 'offline';

		// 显示通知
		if (userId !== senderId) {
			showNotification(`${userName} 离开了聊天室`);
		}

		renderUserList();
	}
}

// 定期清理离线用户（5分钟未活动）
function cleanInactiveUsers() {
	const now = Date.now();
	const fiveMinutes = 5 * 60 * 1000;

	onlineUsers = onlineUsers.filter(user => {
		if (user.status === 'online' && (now - user.lastSeen) > fiveMinutes) {
			user.status = 'offline';
		}
		return user.status === 'online';
	});

	renderUserList();
}

// 用户心跳（每1分钟发送一次）
function sendUserHeartbeat() {
	if (!currentUser) return;

	const heartbeatMsg = {
		type: 'heartbeat',
		userId: senderId,
		name: currentNickname,
		timestamp: new Date().toLocaleString()
	};

	client.publish('chat/user/status', JSON.stringify(heartbeatMsg));
}


// ========================= 辅助功能 ========================
// 添加消息到聊天窗口
function addMessageToChat(message) {
	const isSent = message.sender_id === senderId; //currentUser?.id;
	// const senderName = isSent ? '你' : message.sender;

	const messageElement = document.createElement('div');
	messageElement.classList.add('message');
	messageElement.classList.add(isSent ? 'sent' : 'received');

	// 将换行符和制表符转换为 HTML 标签
	const formattedMessage = message.message
		.replace(/\n/g, '<br>')
		.replace(/\t/g, '&emsp;')
		// .replace(/\s/g, '&nbsp;');

	messageElement.innerHTML = `
        <div class="message_info">
		${isSent ?
			`<div class="message_time">${formatTime(new Date(message.create_at))}</div><div class="message_sender">${message.sender}</div>` :
			`<div class="message_sender">${message.sender}</div><div class="message_time">${formatTime(new Date(message.create_at))}</div>`
		}
		</div>
		<div class="message_text">${formattedMessage}</div>
    `;

	messagesContainer.appendChild(messageElement);
	messagesContainer.scrollTop = messagesContainer.scrollHeight;
}

// 格式化时间 (HH:MM AM/PM)：formatTime(new Date(XXXXXX))
function formatTime(date) {
	const hours = date.getHours();
	const minutes = date.getMinutes().toString().padStart(2, '0');
	const ampm = hours >= 12 ? 'PM' : 'AM';
	const formattedHours = hours % 12 || 12;
	return `${formattedHours}:${minutes} ${ampm}`;
}

// 显示通知
function showNotification(text) {
	const timeString = new Date().toLocaleTimeString().substring(0, 5);// 取xx:xx时分
	document.querySelector('.notification_text').textContent = text;
	document.querySelector('.timestamp').textContent = timeString;
	notification.classList.add('show');
	setTimeout(() => {
		notification.classList.remove('show');
	}, 2000);
}

// 解析客户端id
function analyseClientID() {
	const bk_moyuchat_client = 'bk_moyuchat_client';
	const bk_moyuchat_senderId = 'bk_moyuchat_senderId';
	const bk_moyuchat_nickname = 'bk_moyuchat_nickname';
	const getClientID = localStorage.getItem(bk_moyuchat_client);
	const getSenderID = localStorage.getItem(bk_moyuchat_senderId);
	const getNickName = localStorage.getItem(bk_moyuchat_nickname);
	if (!getClientID) {
		localStorage.setItem(bk_moyuchat_client, clientId);
		localStorage.setItem(bk_moyuchat_senderId, senderId);
	} else {
		clientId = getClientID;
		senderId = getSenderID;
		nickName.innerHTML = getNickName;
	}
	console.log('[analyseClientID]ClientID', clientId);
	console.log('[analyseClientID]SenderID', senderId);
	return getClientID
}

// 解析昵称
function analyseNickname() {
	const bk_moyuchat_nickname = 'bk_moyuchat_nickname';
	const getNickname = localStorage.getItem(bk_moyuchat_nickname);
	if (getNickname) {
		nicknameModal.style.display = 'none';
		currentNickname = getNickname;
		currentUser = {
			id: senderId,
			name: currentNickname
		};
	}
	console.log('[analyseNickname]', currentNickname);
	return getNickname
}

// 设置昵称
function setNickname() {
	const bk_moyuchat_nickname = 'bk_moyuchat_nickname';
	const bk_moyuchat_usercolor = 'bk_moyuchat_usercolor';
	const headColor = userColor.value;
	const nickname = nicknameInput.value.trim();

	if (nickname) {
		currentUser = {
			id: senderId,
			name: nickname
		};
		console.log('[setNickname]', currentUser);

		// 生成随机颜色
		// const randomColor = '#' + Math.floor(Math.random() * 16777215).toString(16);
		localStorage.setItem(bk_moyuchat_usercolor, headColor);

		nicknameModal.style.display = 'none';
		currentNickname = nickname;
		nickName.innerHTML = currentNickname;
		localStorage.setItem(bk_moyuchat_nickname, nickname);
		// console.log('[setNickname]', nickname);
		// initApp();
		// 重新连接MQTT以发送上线通知
		if (window.client) {
			window.client.end();
		}
		window.client = connectToMQTT();
	} else {
		inputTips.innerHTML = '请输入有效的昵称';
	}
	return nickname;
}

// 修改信息
function modifyName() {
	nicknameModal.style.display = '';
	userColor.value = localStorage.getItem('bk_moyuchat_usercolor');
	nicknameInput.value = localStorage.getItem('bk_moyuchat_nickname');
}

// 设置弹窗
function settingModal() {
	infoModal.style.display = '';
}

// 设置弹窗关闭
function closeSettingModal() {
	infoModal.style.display = 'none';
}

// ========================= 初始化 ========================
async function initApp() {
	try {
		// 模拟用户登录 - 实际应用中应替换为真实登录流程
		// const user = await authenticateUser('user@example.com', 'password');
		// const bk_moyuchat_client = localStorage.getItem('bk_moyuchat_client');
		// if (!bk_moyuchat_client) {
		// 	const user = await signInAnonymous();
		// 	if (!user) {
		// 		console.error('无法登录');
		// 		return;
		// 	}
		// }

		// 启动清理定时器
		setInterval(cleanInactiveUsers, 30000); // 每30秒清理一次

		// 设置当前用户 (模拟数据)
		currentUser = {
			id: senderId,
			name: currentNickname
		};

		// 连接MQTT
		window.client = connectToMQTT();

		// 加载历史消息
		await loadHistory();

		// 事件监听
		initEventListeners();

	} catch (error) {
		console.error('初始化错误:', error);
		statusText.textContent = '初始化失败';
	}
}

// 初始化事件监听
function initEventListeners() {
	// 消息发送按钮
	sendButton.addEventListener('click', sendMessage);
	// 消息回车事件绑定
	messageInput.addEventListener('keypress', (e) => {
		if (e.key === 'Enter') {
			if (e.shiftKey) {
				console.log('按下Shift');
				// 如果按下 Ctrl + Enter 组合键，允许换行
				return;
			} else {
				// 如果只按下 Enter 键，阻止默认的换行行为并发送消息
				e.preventDefault();
				sendMessage();
			}
		}
	});
	// 设置昵称按钮
	setNicknameButton.addEventListener('click', setNickname);
	nicknameInput.addEventListener('keypress', (e) => {
		if (e.key === 'Enter') {
			setNickname();
		}
	});
	// 个人信息按钮
	chatInfo.addEventListener('click', modifyName);
	// 设置按钮
	chatSetting.addEventListener('click', settingModal);
	// 设置关闭按钮
	infoClose.addEventListener('click', closeSettingModal);
}

document.addEventListener('DOMContentLoaded', () => {
	// 解析客户端ID
	analyseClientID();
	// 解析昵称
	analyseNickname();
	// 事件监听初始化
	initEventListeners();
	// 启动应用
	initApp();
});


// ========================= 测试区域 ========================
// 模拟MQTT连接状态变化
// setTimeout(() => {
// 	statusDot.classList.add('connected');
// 	statusText.textContent = '已连接';

// 	// 模拟新消息到达
// 	setTimeout(() => {
// 		addMessageToChat({ sender: 'Alex Johnson', message: '有人试过发送图片吗？', create_at: new Date().toLocaleString(), isSent: false });
// 		showNotification('Alex Johnson发送了新消息');
// 	}, 2000);

// 	// 模拟用户加入
// 	setTimeout(() => {
// 		showNotification('Taylor Swift加入了聊天室');
// 	}, 5000);
// }, 1500);
