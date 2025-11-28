// ===============================================================
//  ROBOT CONTROLLER + MÉTRICAS WEB ↔ ROS
// ===============================================================

class RobotController {
    constructor() {
        this.ros = null;
        this.cmdVelPublisher = null;
        this.odomListener = null;
        this.isConnected = false;

        // Configurações de velocidade
        this.maxLinearSpeed = 0.5;
        this.maxAngularSpeed = 1.0;

        // Estado do joystick
        this.joystickActive = false;
        this.lastVx = 0;
        this.lastVz = 0;

        // Estado da odometria
        this.odomReset = false;
        this.originX = 0;
        this.originY = 0;
        this.originYaw = 0;

        // Última posição conhecida
        this.lastKnownX = 0;
        this.lastKnownY = 0;
        this.lastKnownYaw = 0;

        // Estado do robô
        this.robotState = 'DESCONHECIDO';
        this.navigationState = 'IDLE';

        // Métrica: timestamp do último comando enviado
        this.lastCmdTimestamp = null;

        this.init();
    }

    // ===============================================================
    // === MÉTRICAS DE DESEMPENHO ====================================
    // ===============================================================
    logMetric(metric, value) {
        fetch('/log_metric/', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                metric: metric,
                value: value,
                timestamp: Date.now()
            })
        }).catch(err => console.warn('⚠️ Falha ao enviar métrica:', err));
    }

    // ===============================================================
    // === INICIALIZAÇÃO E INTERFACE ==================================
    // ===============================================================
    init() {
        this.bindEvents();
        this.setupJoystick();
        this.updateSpeedDisplays();
        this.updateRobotStateDisplay('DESCONECTADO');
    }

    bindEvents() {
        document.getElementById('connectBtn').addEventListener('click', () => {
            if (!this.isConnected) {
                this.connect();
            } else {
                this.disconnect();
            }
        });

        document.getElementById('linearSpeedSlider').addEventListener('input', (e) => {
            this.maxLinearSpeed = parseFloat(e.target.value);
            this.updateSpeedDisplays();
        });

        document.getElementById('angularSpeedSlider').addEventListener('input', (e) => {
            this.maxAngularSpeed = parseFloat(e.target.value);
            this.updateSpeedDisplays();
        });

        document.querySelectorAll('.btn-direction').forEach(btn => {
            btn.addEventListener('mousedown', (e) => {
                const vx = parseFloat(e.currentTarget.dataset.vx) * this.maxLinearSpeed;
                const vz = parseFloat(e.currentTarget.dataset.vz) * this.maxAngularSpeed;
                this.publishCmdVel(vx, vz);
            });

            btn.addEventListener('mouseup', () => this.publishCmdVel(0, 0));
            btn.addEventListener('mouseleave', () => this.publishCmdVel(0, 0));

            btn.addEventListener('touchstart', (e) => {
                e.preventDefault();
                const vx = parseFloat(e.currentTarget.dataset.vx) * this.maxLinearSpeed;
                const vz = parseFloat(e.currentTarget.dataset.vz) * this.maxAngularSpeed;
                this.publishCmdVel(vx, vz);
            });

            btn.addEventListener('touchend', (e) => {
                e.preventDefault();
                this.publishCmdVel(0, 0);
            });
        });

        document.getElementById('stopBtn').addEventListener('click', () => {
            this.stopRobot();
        });

        document.getElementById('goToPoseBtn').addEventListener('click', () => {
            this.sendGoal();
        });

        document.querySelectorAll('.waypoint-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const x = parseFloat(e.currentTarget.dataset.x);
                const y = parseFloat(e.currentTarget.dataset.y);
                const yaw = e.currentTarget.dataset.yaw ? parseFloat(e.currentTarget.dataset.yaw) * Math.PI / 180 : NaN;
                this.sendRelativeGoal(x, y, yaw);
            });
        });

        document.getElementById('resetOdomBtn').addEventListener('click', () => this.resetOdometry(false));
        document.getElementById('resetOdomWithYawBtn').addEventListener('click', () => this.resetOdometry(true));
        document.getElementById('clearLogsBtn').addEventListener('click', () => {
            document.getElementById('logs').innerHTML = '';
        });
    }

    updateSpeedDisplays() {
        document.getElementById('linearSpeedValue').textContent = `${this.maxLinearSpeed.toFixed(2)} m/s`;
        document.getElementById('angularSpeedValue').textContent = `${this.maxAngularSpeed.toFixed(2)} rad/s`;
    }

    // ===============================================================
    // === CONEXÃO ROS BRIDGE =========================================
    // ===============================================================
    connect() {
        try {
            this.ros = new ROSLIB.Ros({
                url: 'ws://192.168.68.131:9090' // ajuste seu IP
            });

            this.ros.on('connection', () => {
                this.isConnected = true;
                this.updateConnectionStatus('Conectado', true);
                this.log('Conectado ao ROS Bridge', 'success');
                this.setupTopics();
                this.updateRobotStateDisplay('PRONTO');
            });

            this.ros.on('error', (error) => {
                this.log(`Erro na conexão: ${error}`, 'error');
                console.error('ROS Error:', error);
                this.updateRobotStateDisplay('ERRO DE CONEXÃO');
            });

            this.ros.on('close', () => {
                this.isConnected = false;
                this.updateConnectionStatus('Desconectado', false);
                this.log('Conexão fechada', 'warn');
                this.updateRobotStateDisplay('DESCONECTADO');
            });

        } catch (error) {
            this.log(`Erro ao conectar: ${error}`, 'error');
            this.updateRobotStateDisplay('ERRO');
        }
    }

    disconnect() {
        if (this.ros) {
            this.ros.close();
        }
        this.isConnected = false;
        this.updateConnectionStatus('Desconectado', false);
        this.updateRobotStateDisplay('DESCONECTADO');
    }

    updateConnectionStatus(status, connected) {
        const statusElement = document.getElementById('status');
        const connectBtn = document.getElementById('connectBtn');

        statusElement.textContent = status;
        statusElement.className = `badge ${connected ? 'bg-success' : 'bg-danger'}`;
        connectBtn.innerHTML = connected
            ? '<i class="fas fa-plug me-2"></i>Desconectar'
            : '<i class="fas fa-plug me-2"></i>Conectar';
        connectBtn.className = connected ? 'btn btn-warning' : 'btn btn-success';
    }

    // ===============================================================
    // === TÓPICOS E SERVIÇOS ROS =====================================
    // ===============================================================
    setupTopics() {
        this.cmdVelPublisher = new ROSLIB.Topic({
            ros: this.ros,
            name: '/cmd_vel',
            messageType: 'geometry_msgs/Twist'
        });

        this.odomListener = new ROSLIB.Topic({
            ros: this.ros,
            name: '/odometry/filtered',
            messageType: 'nav_msgs/Odometry'
        });

        // ✅ Coleta de latência Web↔ROS aqui
        this.odomListener.subscribe((message) => {
            this.updateRobotStatus(message);
            if (this.lastCmdTimestamp) {
                const latency = performance.now() - this.lastCmdTimestamp;
                this.logMetric('cmd_to_feedback_latency_ms', latency);
                console.log(`📡 Latência Web↔ROS: ${latency.toFixed(2)} ms`);
                this.lastCmdTimestamp = null;
            }
        });

        this.movingListener = new ROSLIB.Topic({
            ros: this.ros,
            name: '/imu/is_moving',
            messageType: 'std_msgs/Bool'
        });

        this.movingListener.subscribe((message) => {
            this.updateMovingStatus(message.data);
        });
    }

    // ===============================================================
    // === PUBLICAÇÃO DE COMANDO ======================================
    // ===============================================================
    publishCmdVel(linearX, angularZ) {
        if (!this.isConnected) return;

        try {
            const cmdVel = {
                linear: { x: linearX, y: 0.0, z: 0.0 },
                angular: { x: 0.0, y: 0.0, z: angularZ }
            };

            // 🔹 Marca o instante do envio
            this.lastCmdTimestamp = performance.now();

            // Publica o comando
            this.cmdVelPublisher.publish(cmdVel);

            // Loga a métrica (envio)
            this.logMetric('ui_to_publish_latency_ms', 0);

            console.log(`📤 Publicando: vx=${linearX.toFixed(2)}, wz=${angularZ.toFixed(2)}`);

        } catch (error) {
            console.error('Erro ao publicar cmd_vel:', error);
        }
    }

    stopRobot() {
        if (this.isConnected) {
            this.publishCmdVel(0, 0);
            this.log('Robô parado', 'info');
            this.updateRobotStateDisplay('PARADO');
        }
    }

    // ===============================================================
    // === STATUS, LOGS E INTERFACE ====================================
    // ===============================================================
    updateRobotStatus(odomMsg) {
        if (!this.isConnected) return;

        const position = odomMsg.pose.pose.position;
        const orientation = odomMsg.pose.pose.orientation;
        const twist = odomMsg.twist.twist;

        this.lastKnownX = position.x;
        this.lastKnownY = position.y;
        this.lastKnownYaw = this.quaternionToYaw(orientation);

        document.getElementById('position').textContent =
            `${this.lastKnownX.toFixed(2)}, ${this.lastKnownY.toFixed(2)}`;
        document.getElementById('orientation').textContent =
            `${(this.lastKnownYaw * 180 / Math.PI).toFixed(1)}°`;
    }

    updateMovingStatus(isMoving) {
        document.getElementById('movingStatus').textContent = isMoving ? 'Sim' : 'Não';
        document.getElementById('movingStatus').className =
            `badge ${isMoving ? 'bg-success' : 'bg-danger'}`;
    }

    updateRobotStateDisplay(state) {
        const stateElement = document.getElementById('robotState');
        if (!stateElement) return;

        stateElement.textContent = state;
        const stateClasses = {
            'DESCONECTADO': 'bg-secondary',
            'ERRO': 'bg-danger',
            'PARADO': 'bg-secondary',
            'PRONTO': 'bg-success',
            'NAVEGANDO': 'bg-primary',
            'RESETANDO ODOMETRIA': 'bg-warning'
        };

        stateElement.className = `badge ${stateClasses[state] || 'bg-secondary'}`;
    }

    quaternionToYaw(q) {
        const siny_cosp = 2 * (q.w * q.z + q.x * q.y);
        const cosy_cosp = 1 - 2 * (q.y * q.y + q.z * q.z);
        return Math.atan2(siny_cosp, cosy_cosp);
    }

    log(message, type = 'info') {
        const logsContainer = document.getElementById('logs');
        const logEntry = document.createElement('div');
        logEntry.className = `log-entry ${type}`;
        logEntry.textContent = `[${new Date().toLocaleTimeString()}] ${message}`;
        logsContainer.appendChild(logEntry);
        logsContainer.scrollTop = logsContainer.scrollHeight;
    }
}

// ===============================================================
// === MÉTRICAS DE CARREGAMENTO DA PÁGINA =========================
// ===============================================================
window.addEventListener('load', () => {
    setTimeout(() => {
        const [entry] = performance.getEntriesByType('navigation');
        if (entry && window.robotController) {
            window.robotController.logMetric('page_load_ms', entry.loadEventEnd - entry.startTime);
            window.robotController.logMetric('ttfb_ms', entry.responseStart - entry.startTime);
            window.robotController.logMetric('dom_interactive_ms', entry.domInteractive - entry.startTime);
        }
    }, 500);
});

// ===============================================================
// === INICIALIZAÇÃO DO CONTROLADOR ===============================
// ===============================================================
document.addEventListener('DOMContentLoaded', () => {
    window.robotController = new RobotController();
    console.log('🤖 Robot Controller inicializado com métricas');
});
