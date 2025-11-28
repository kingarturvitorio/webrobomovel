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

        // NOVO: Estado do robô
        this.robotState = 'DESCONHECIDO';
        this.navigationState = 'IDLE'; // Para acompanhar navegação

        this.init();

        
    }

    init() {
        this.bindEvents();
        this.setupJoystick();
        this.updateSpeedDisplays();
        // NOVO: Inicializa estado do robô
        this.updateRobotStateDisplay('DESCONECTADO');
    }

    bindEvents() {
        // Botão de conexão
        document.getElementById('connectBtn').addEventListener('click', () => {
            if (!this.isConnected) {
                this.connect();
            } else {
                this.disconnect();
            }
        });

        // Controles de velocidade
        document.getElementById('linearSpeedSlider').addEventListener('input', (e) => {
            this.maxLinearSpeed = parseFloat(e.target.value);
            this.updateSpeedDisplays();
        });

        document.getElementById('angularSpeedSlider').addEventListener('input', (e) => {
            this.maxAngularSpeed = parseFloat(e.target.value);
            this.updateSpeedDisplays();
        });

        // Botões de direção
        document.querySelectorAll('.btn-direction').forEach(btn => {
            btn.addEventListener('mousedown', (e) => {
                const vx = parseFloat(e.currentTarget.dataset.vx) * this.maxLinearSpeed;
                const vz = parseFloat(e.currentTarget.dataset.vz) * this.maxAngularSpeed;
                this.publishCmdVel(vx, vz);
            });

            btn.addEventListener('mouseup', () => {
                this.publishCmdVel(0, 0);
            });

            btn.addEventListener('mouseleave', () => {
                this.publishCmdVel(0, 0);
            });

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

        // Botão de parada
        document.getElementById('stopBtn').addEventListener('click', () => {
            this.stopRobot();
        });

        // Navegação para ponto
        document.getElementById('goToPoseBtn').addEventListener('click', () => {
            this.sendGoal();
        });

        // Waypoints pré-definidos
        document.querySelectorAll('.waypoint-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const x = parseFloat(e.currentTarget.dataset.x);
                const y = parseFloat(e.currentTarget.dataset.y);
                const yaw = e.currentTarget.dataset.yaw ? parseFloat(e.currentTarget.dataset.yaw) * Math.PI / 180 : NaN;
                this.sendRelativeGoal(x, y, yaw);
            });
        });

        // Controles de odometria
        document.getElementById('resetOdomBtn').addEventListener('click', () => {
            this.resetOdometry(false);
        });

        document.getElementById('resetOdomWithYawBtn').addEventListener('click', () => {
            this.resetOdometry(true);
        });

        // Limpar logs
        document.getElementById('clearLogsBtn').addEventListener('click', () => {
            document.getElementById('logs').innerHTML = '';
        });
    }

    updateSpeedDisplays() {
        document.getElementById('linearSpeedValue').textContent = `${this.maxLinearSpeed.toFixed(2)} m/s`;
        document.getElementById('angularSpeedValue').textContent = `${this.maxAngularSpeed.toFixed(2)} rad/s`;
    }

    setupJoystick() {
        const joystick = document.getElementById('joystick');
        const handle = joystick.querySelector('.joystick-handle');

        let isDragging = false;
        let joystickRect = null;
        let joystickInterval = null;
        const maxDistance = 70;

        const updateJoystickRect = () => {
            joystickRect = joystick.getBoundingClientRect();
        };

        const getRelativePosition = (clientX, clientY) => {
            if (!joystickRect) return { x: 0, y: 0 };

            const centerX = joystickRect.left + joystickRect.width / 2;
            const centerY = joystickRect.top + joystickRect.height / 2;

            const x = clientX - centerX;
            const y = clientY - centerY;

            return { x, y };
        };

        const updateJoystick = (clientX, clientY) => {
            if (!joystickRect) return;

            const pos = getRelativePosition(clientX, clientY);
            const distance = Math.sqrt(pos.x * pos.x + pos.y * pos.y);
            const limitedDistance = Math.min(distance, maxDistance);
            const scale = limitedDistance / distance;
            const boundedX = pos.x * scale;
            const boundedY = pos.y * scale;

            handle.style.left = `calc(50% + ${boundedX}px)`;
            handle.style.top = `calc(50% + ${boundedY}px)`;
            handle.style.transform = 'translate(-50%, -50%)';
            handle.style.transition = 'none';

            // 🔥 CORREÇÃO: Invertido o sinal do angular
            const linear = -boundedY / maxDistance;
            const angular = -boundedX / maxDistance;  // 🔥 INVERTIDO

            this.lastVx = linear * this.maxLinearSpeed;
            this.lastVz = angular * this.maxAngularSpeed;

            // DEBUG
            console.log(`Joystick: linear=${linear.toFixed(2)}, angular=${angular.toFixed(2)}`);
        };

        const startJoystick = (clientX, clientY) => {
            updateJoystickRect();
            isDragging = true;
            this.joystickActive = true;
            handle.classList.add('active');
            joystick.classList.add('active');
            handle.style.transition = 'none';
            updateJoystick(clientX, clientY);

            // 🔥 CORREÇÃO: Timer para publicação contínua
            if (joystickInterval) {
                clearInterval(joystickInterval);
            }

            joystickInterval = setInterval(() => {
                if (isDragging && this.isConnected) {
                    this.publishCmdVel(this.lastVx, this.lastVz);
                }
            }, 100); // Publica a cada 100ms
        };

        const endJoystick = () => {
            if (isDragging) {
                isDragging = false;
                this.joystickActive = false;
                handle.classList.remove('active');
                joystick.classList.remove('active');
                handle.style.transition = 'left 0.3s ease-out, top 0.3s ease-out';

                // 🔥 CORREÇÃO: Para o timer e para o robô
                if (joystickInterval) {
                    clearInterval(joystickInterval);
                    joystickInterval = null;
                }

                this.resetJoystick();
                this.publishCmdVel(0, 0);
            }
        };

        // Eventos
        joystick.addEventListener('mousedown', (e) => {
            e.preventDefault();
            startJoystick(e.clientX, e.clientY);
        });

        document.addEventListener('mousemove', (e) => {
            if (isDragging) {
                e.preventDefault();
                updateJoystick(e.clientX, e.clientY);
            }
        });

        document.addEventListener('mouseup', (e) => {
            if (isDragging) {
                e.preventDefault();
                endJoystick();
            }
        });

        // Touch events
        joystick.addEventListener('touchstart', (e) => {
            e.preventDefault();
            const touch = e.touches[0];
            startJoystick(touch.clientX, touch.clientY);
        });

        document.addEventListener('touchmove', (e) => {
            if (isDragging) {
                e.preventDefault();
                const touch = e.touches[0];
                updateJoystick(touch.clientX, touch.clientY);
            }
        });

        document.addEventListener('touchend', endJoystick);
        document.addEventListener('touchcancel', endJoystick);

        window.addEventListener('resize', updateJoystickRect);
        window.addEventListener('scroll', updateJoystickRect);

        updateJoystickRect();
    }

    resetJoystick() {
        const handle = document.querySelector('.joystick-handle');
        const joystick = document.getElementById('joystick');

        // CORREÇÃO: Reset usando left/top em vez de transform
        handle.style.left = '50%';
        handle.style.top = '50%';
        handle.style.transform = 'translate(-50%, -50%)';
        handle.style.transition = 'left 0.3s ease-out, top 0.3s ease-out';
        joystick.classList.remove('active');

        if (this.isConnected) {
            this.publishCmdVel(0, 0);
        }
    }

    connect() {
        try {
            this.ros = new ROSLIB.Ros({
                url: 'ws://192.168.68.131:9090'
            });

            this.ros.on('connection', () => {
                this.isConnected = true;
                this.updateConnectionStatus('Conectado', true);
                this.log('Conectado ao ROS Bridge', 'success');
                this.setupTopics();
                // NOVO: Atualiza estado quando conecta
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
            console.error('Connection error:', error);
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
        connectBtn.innerHTML = connected ?
            '<i class="fas fa-plug me-2"></i>Desconectar' :
            '<i class="fas fa-plug me-2"></i>Conectar';
        connectBtn.className = connected ? 'btn btn-warning' : 'btn btn-success';
    }

    setupTopics() {
        // Publisher para comando de velocidade
        this.cmdVelPublisher = new ROSLIB.Topic({
            ros: this.ros,
            name: '/cmd_vel',
            messageType: 'geometry_msgs/Twist'
        });

        // Listener para odometria
        this.odomListener = new ROSLIB.Topic({
            ros: this.ros,
            name: '/odometry/filtered',
            messageType: 'nav_msgs/Odometry'
        });

        this.odomListener.subscribe((message) => {
            this.updateRobotStatus(message);
        });

        // Listener para status de movimento
        this.movingListener = new ROSLIB.Topic({
            ros: this.ros,
            name: '/imu/is_moving',
            messageType: 'std_msgs/Bool'
        });

        this.movingListener.subscribe((message) => {
            this.updateMovingStatus(message.data);
        });

        // NOVO: Listener para estado de navegação (se disponível)
        this.navStateListener = new ROSLIB.Topic({
            ros: this.ros,
            name: '/go_to_pose_server/state',
            messageType: 'std_msgs/String'
        });

        // NO reset_odom.js - Adicione este listener
        this.resetStateListener = new ROSLIB.Topic({
            ros: this.ros,
            name: '/reset_odom_server/state',
            messageType: 'std_msgs/String'
        });

        this.resetStateListener.subscribe((message) => {
            this.updateResetState(message.data);
        });

        this.navStateListener.subscribe((message) => {
            this.updateNavigationState(message.data);
        });

        // Serviço para navegação
        this.goToPoseService = new ROSLIB.Service({
            ros: this.ros,
            name: '/go_to_pose',
            serviceType: 'robot_controller_interfaces/srv/GoToPose'
        });

        // Serviço para reset de odometria
        this.resetOdomService = new ROSLIB.Service({
            ros: this.ros,
            name: '/reset_odom',
            serviceType: 'std_srvs/srv/Empty'
        });

        // Serviço para cancelar navegação
        this.cancelNavService = new ROSLIB.Service({
            ros: this.ros,
            name: '/cancel_navigation',
            serviceType: 'std_srvs/srv/Empty'
        });

        this.log('Tópicos e serviços ROS configurados', 'info');
    }

    // Método para atualizar estado do reset
    updateResetState(state) {
        const stateMap = {
            'RESETTING': 'RESETANDO ODOMETRIA',
            'RESET_COMPLETE': 'PRONTO',
            'RESET_FAILED': 'ERRO NO RESET'
        };

        const displayState = stateMap[state] || state;
        this.updateRobotStateDisplay(displayState);

        // Se o reset foi completado, volta para estado normal após 2 segundos
        if (state === 'RESET_COMPLETE') {
            setTimeout(() => {
                this.updateRobotStateDisplay('PRONTO');
            }, 2000);
        }
    }

    publishCmdVel(linearX, angularZ) {
        if (!this.isConnected) return;

        try {
            const cmdVel = {
                linear: { x: linearX, y: 0.0, z: 0.0 },
                angular: { x: 0.0, y: 0.0, z: angularZ }
            };

            // 🔥 Publica sempre, mesmo se os valores forem os mesmos
            this.cmdVelPublisher.publish(cmdVel);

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

    sendGoal() {
        if (!this.isConnected) {
            this.log('Conecte-se ao ROS primeiro', 'warn');
            return;
        }

        const goalX = parseFloat(document.getElementById('goalX').value);
        const goalY = parseFloat(document.getElementById('goalY').value);
        const goalYawInput = document.getElementById('goalYaw').value;

        let goalYaw = NaN;
        if (goalYawInput) {
            goalYaw = parseFloat(goalYawInput) * Math.PI / 180;
        }

        this.log(`Navegando para: X=${goalX}, Y=${goalY}, Yaw=${goalYawInput || 'Não definido'}`, 'info');
        this.callGoToPose(goalX, goalY, goalYaw);
    }

    sendRelativeGoal(relX, relY, relYaw = NaN) {
        if (!this.isConnected) {
            this.log('Conecte-se ao ROS primeiro', 'warn');
            return;
        }

        if (!this.odomReset) {
            this.log('Zere a odometria primeiro para usar navegação relativa!', 'warn');
            return;
        }

        const absX = this.originX + relX * Math.cos(this.originYaw) - relY * Math.sin(this.originYaw);
        const absY = this.originY + relX * Math.sin(this.originYaw) + relY * Math.cos(this.originYaw);
        const absYaw = !isNaN(relYaw) ? this.originYaw + relYaw : NaN;

        this.log(`Navegação relativa: ΔX=${relX.toFixed(2)}m, ΔY=${relY.toFixed(2)}m → X=${absX.toFixed(2)}, Y=${absY.toFixed(2)}`, 'info');
        this.callGoToPose(absX, absY, absYaw);
    }

    callGoToPose(x, y, yaw = NaN) {
        if (!this.isConnected) {
            this.log('Conecte-se ao ROS primeiro', 'warn');
            return;
        }

        console.log('=== DEBUG callGoToPose ===');
        console.log('x:', x, 'y:', y, 'yaw:', yaw);

        const request = new ROSLIB.ServiceRequest({
            x: x,
            y: y,
            yaw: isNaN(yaw) ? 0.0 : yaw
        });

        this.log(`Enviando requisição para serviço /go_to_pose: x=${x}, y=${y}, yaw=${yaw}`, 'info');

        // NOVO: Atualiza estado para navegação
        this.updateRobotStateDisplay('INICIANDO NAVEGAÇÃO');

        try {
            this.goToPoseService.callService(request, (result) => {
                console.log('=== RESPOSTA DO SERVIÇO ===');
                console.log('Result:', result);

                if (result.success) {
                    this.log(`✅ Navegação para (${x.toFixed(2)}, ${y.toFixed(2)}) iniciada com sucesso`, 'success');
                    this.updateRobotStateDisplay('NAVEGANDO');
                } else {
                    this.log(`❌ Erro na navegação: ${result.message}`, 'error');
                    this.updateRobotStateDisplay('FALHA NA NAVEGAÇÃO');

                    // Volta para estado normal após 3 segundos
                    setTimeout(() => {
                        this.updateRobotStateDisplay('PRONTO');
                    }, 3000);
                }
            });
        } catch (error) {
            console.error('Erro ao chamar serviço:', error);
            this.log(`❌ Erro ao chamar serviço: ${error}`, 'error');
            this.updateRobotStateDisplay('ERRO');
        }
    }

    resetOdometry(resetYaw = false) {
        if (!this.isConnected) {
            this.log('Conecte-se ao ROS primeiro', 'warn');
            return;
        }

        const request = new ROSLIB.ServiceRequest({});

        // NOVO: Atualiza estado durante o reset
        this.updateRobotStateDisplay('RESETANDO ODOMETRIA');

        this.resetOdomService.callService(request, (result) => {
            this.originX = this.lastKnownX || 0;
            this.originY = this.lastKnownY || 0;
            this.originYaw = resetYaw ? (this.lastKnownYaw || 0) : 0;

            this.odomReset = true;

            this.log(`Odometria zerada! Origem: X=${this.originX.toFixed(3)}, Y=${this.originY.toFixed(3)}${resetYaw ? `, Yaw=${(this.originYaw * 180 / Math.PI).toFixed(1)}°` : ''}`, 'success');

            document.getElementById('referenceFrame').textContent = 'Zerada';
            document.getElementById('referenceFrame').className = 'badge bg-success';

            // NOVO: Volta para estado normal
            this.updateRobotStateDisplay('PRONTO');
        });
    }

    cancelNavigation() {
        if (!this.isConnected) return;

        const request = new ROSLIB.ServiceRequest({});
        this.cancelNavService.callService(request, (result) => {
            this.log('Navegação cancelada', 'info');
            this.updateRobotStateDisplay('PRONTO');
        });
    }

    // NOVO: Métodos para atualizar estado do robô
    updateRobotStatus(odomMsg) {
        if (!this.isConnected) return;

        const position = odomMsg.pose.pose.position;
        const orientation = odomMsg.pose.pose.orientation;
        const twist = odomMsg.twist.twist; // NOVO: Para detectar movimento

        this.lastKnownX = position.x;
        this.lastKnownY = position.y;
        this.lastKnownYaw = this.quaternionToYaw(orientation);

        let displayX = position.x;
        let displayY = position.y;
        let displayYaw = this.lastKnownYaw * 180 / Math.PI;

        if (this.odomReset) {
            const dx = position.x - this.originX;
            const dy = position.y - this.originY;

            displayX = dx * Math.cos(-this.originYaw) - dy * Math.sin(-this.originYaw);
            displayY = dx * Math.sin(-this.originYaw) + dy * Math.cos(-this.originYaw);
            displayYaw = (this.lastKnownYaw - this.originYaw) * 180 / Math.PI;

            while (displayYaw > 180) displayYaw -= 360;
            while (displayYaw < -180) displayYaw += 360;
        }

        document.getElementById('position').textContent = `${displayX.toFixed(2)}, ${displayY.toFixed(2)}`;
        document.getElementById('orientation').textContent = `${displayYaw.toFixed(1)}°`;

        // NOVO: Atualiza estado baseado na velocidade (se não estiver navegando)
        if (this.navigationState === 'IDLE') {
            this.updateStateFromVelocity(twist);
        }

        // DEBUG: Mostra também o yaw absoluto
        console.log(`Yaw: absoluto=${(this.lastKnownYaw * 180 / Math.PI).toFixed(1)}°, relativo=${displayYaw.toFixed(1)}°, origem=${(this.originYaw * 180 / Math.PI).toFixed(1)}°`);
    }

    updateStateFromVelocity(twist) {
        const linearSpeed = Math.abs(twist.linear.x);
        const angularSpeed = Math.abs(twist.angular.z);

        let newState = 'PARADO';

        if (linearSpeed > 0.05 || angularSpeed > 0.1) {
            if (linearSpeed > 0.05 && angularSpeed > 0.1) {
                newState = 'MOVENDO E GIRANDO';
            } else if (linearSpeed > 0.05) {
                newState = twist.linear.x > 0 ? 'ANDANDO FRENTE' : 'ANDANDO TRÁS';
            } else if (angularSpeed > 0.1) {
                newState = twist.angular.z > 0 ? 'GIRANDO ESQUERDA' : 'GIRANDO DIREITA';
            }
        } else if (this.isConnected) {
            newState = 'PRONTO';
        }

        this.updateRobotStateDisplay(newState);
    }

    updateNavigationState(state) {
        this.navigationState = state;

        const stateMap = {
            'IDLE': 'PRONTO',
            'ALIGN_START': 'ALINHANDO',
            'CRUISE': 'NAVEGANDO',
            'FINAL_ALIGN': 'ALINHAMENTO FINAL',
            'DONE': 'CHEGOU AO DESTINO',
            'FAILED': 'FALHA NA NAVEGAÇÃO'
        };

        const displayState = stateMap[state] || state;
        this.updateRobotStateDisplay(displayState);
    }

    updateRobotStateDisplay(state) {
        this.robotState = state;
        const stateElement = document.getElementById('robotState');

        if (stateElement) {
            stateElement.textContent = state;

            // Adiciona cores baseadas no estado
            const stateClasses = {
                'DESCONECTADO': 'bg-secondary',
                'ERRO': 'bg-danger',
                'ERRO DE CONEXÃO': 'bg-danger',
                'PARADO': 'bg-secondary',
                'PRONTO': 'bg-success',
                'ANDANDO FRENTE': 'bg-primary',
                'ANDANDO TRÁS': 'bg-warning',
                'GIRANDO ESQUERDA': 'bg-info',
                'GIRANDO DIREITA': 'bg-info',
                'MOVENDO E GIRANDO': 'bg-primary',
                'INICIANDO NAVEGAÇÃO': 'bg-warning',
                'ALINHANDO': 'bg-warning',
                'NAVEGANDO': 'bg-primary',
                'ALINHAMENTO FINAL': 'bg-warning',
                'CHEGOU AO DESTINO': 'bg-success',
                'FALHA NA NAVEGAÇÃO': 'bg-danger',
                'RESETANDO ODOMETRIA': 'bg-warning'
            };

            // Remove classes anteriores
            stateElement.className = 'badge';
            // Adiciona classe nova
            stateElement.classList.add(stateClasses[state] || 'bg-secondary');
        }
    }

    updateMovingStatus(isMoving) {
        if (!this.isConnected) return;

        document.getElementById('movingStatus').textContent = isMoving ? 'Sim' : 'Não';
        document.getElementById('movingStatus').className = `badge ${isMoving ? 'bg-success' : 'bg-danger'}`;
    }

    quaternionToYaw(q) {
        // Método mais robusto para converter quaternion para yaw
        const x = q.x;
        const y = q.y;
        const z = q.z;
        const w = q.w;

        // Yaw (z-axis rotation)
        const siny_cosp = 2 * (w * z + x * y);
        const cosy_cosp = 1 - 2 * (y * y + z * z);
        const yaw = Math.atan2(siny_cosp, cosy_cosp);

        return yaw;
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

// Inicializar quando a página carregar
document.addEventListener('DOMContentLoaded', () => {
    window.robotController = new RobotController();
    console.log('Robot Controller inicializado');
});