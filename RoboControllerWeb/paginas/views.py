from django.shortcuts import render

from django.views.generic import TemplateView

from .models import WebMetric
import json
from django.http import JsonResponse
from django.views.decorators.csrf import csrf_exempt
import websocket
import numpy as np
# Create your views here.


import subprocess
import os
import signal

class IndexView(TemplateView):
    template_name = 'paginas/modelo-lic.html'

class SobreView(TemplateView):
    template_name = 'paginas/sobre.html'

class AtuadoresSensoresView(TemplateView):
    template_name = 'paginas/atuadoressensores.html'

class GraficosView(TemplateView):
    template_name = 'paginas/graficos.html'

class ManualView(TemplateView):
    template_name = 'paginas/manual.html'

class PlantioView(TemplateView):
    template_name = 'paginas/plantio.html'

class ROSView(TemplateView):
    template_name = 'paginas/ros.html'

class ROSView2(TemplateView):
    template_name = 'paginas/ros2.html'

def mapa(request):
    return render(request, 'paginas/mapa.html')

def waypoints(request):
    return render(request, 'paginas/waypoint.html')

@csrf_exempt
def enviar_rota(request):
    if request.method == 'POST':
        dados = json.loads(request.body)
        rota = dados.get('rota', [])
        # Aqui você pode processar a rota, salvar no banco de dados ou enviar para uma API
        # Exemplo de envio para uma API externa:
        # response = requests.post('https://sua-api.com/endpoint', json=rota)
        return JsonResponse({'status': 'sucesso', 'rota_recebida': rota})
    return JsonResponse({'status': 'falha'}, status=400)


# # Armazena waypoints recebidos
# Função generate_waypoints
# Esta função será responsável por receber os dados de GPS (waypoints) de um tópico ROS e armazená-los de forma dinâmica. Vamos criar um buffer para armazenar os waypoints recebidos.
waypoints_buffer = []

def generate_waypoints(waypoint):
    """
    Recebe waypoints de um tópico ROS e armazena-os em um buffer.
    """
    global waypoints_buffer
    waypoints_buffer.append([waypoint['lat'], waypoint['lng']])


@csrf_exempt
def iniciar_rota(request):
    if request.method == 'POST':
        dados = json.loads(request.body)
        waypoints = dados.get('waypoints', [])

        # Conectando ao servidor WebSocket ROS2 usando websocket-client
        ws = websocket.WebSocket()  # Inicialize a classe WebSocket
        ws.connect("ws://192.168.68.117:9090")  # Conecte ao servidor WebSocket ROS2
        
        # Enviando os waypoints para o ROS2
        ros_command = {
            "op": "publish",
            "topic": "/waypoints_topic",  # Substitua com o nome do tópico desejado
            "msg": {
                "data": json.dumps(waypoints)
            }
        }
        
        ws.send(json.dumps(ros_command))
        ws.close()

        return JsonResponse({'status': 'success', 'message': 'Waypoints enviados ao ROS2 com sucesso.'})
    
    return JsonResponse({'status': 'error', 'message': 'Método inválido.'}, status=400)


# @csrf_exempt
# def iniciar_rota(request):
#     if request.method == 'POST':
#         # Usar os waypoints armazenados dinamicamente
#         global waypoints_buffer
#         waypoints = waypoints_buffer.copy()  # Faz uma cópia do buffer para enviar
#         print(waypoints)
        
#         if not waypoints:
#             return JsonResponse({'status': 'error', 'message': 'Nenhum waypoint disponível.'}, status=400)

#         # Conectando ao servidor WebSocket ROS2 usando websocket-client
#         ws = websocket.WebSocket()
#         ws.connect("ws://192.168.68.117:9090")
        
#         # Enviando os waypoints para o ROS2
#         ros_command = {
#             "op": "publish",
#             "topic": "/waypoints_topic",  # Substitua com o nome do tópico desejado
#             "msg": {
#                 "data": json.dumps(waypoints)
#             }
#         }
#         ws.send(json.dumps(ros_command))
#         ws.close()

#         # Limpar o buffer após enviar
#         waypoints_buffer.clear()

#         return JsonResponse({'status': 'success', 'message': 'Waypoints enviados ao ROS2 com sucesso.'})
    
#     return JsonResponse({'status': 'error', 'message': 'Método inválido.'}, status=400)


def generate_path(request):
    # Captura das coordenadas do retângulo (em lat/long)
    lat1 = float(request.GET.get('lat1'))
    lon1 = float(request.GET.get('lon1'))
    lat2 = float(request.GET.get('lat2'))
    lon2 = float(request.GET.get('lon2'))

    # Conversão para coordenadas cartesianas
    # Você pode usar uma biblioteca como pyproj se precisar de maior precisão

    # Definição da largura do implemento da máquina (em metros)
    implement_width = 0.0001  # por exemplo

    # Geração dos pontos do retângulo
    x_coords = np.linspace(lon1, lon2, num=int((lon2-lon1)/implement_width))
    y_coords = [lat1, lat2]

    path = []

    # Criando o caminho zigue-zague
    for i, x in enumerate(x_coords):
        if i % 2 == 0:
            path.append((x, lat1))
            path.append((x, lat2))
        else:
            path.append((x, lat2))
            path.append((x, lat1))

    # Retornar o caminho como JSON
    return JsonResponse({'path': path})


# Variável para armazenar o processo do nó ROS2
pure_pursuit_process = None

# Função para iniciar o nó
@csrf_exempt
def start_node(request):
    global pure_pursuit_process
    if request.method == 'POST':
        # Verifica se o nó já está rodando
        if pure_pursuit_process is None:
            try:
                # Iniciar o nó ROS2 (executa o comando `ros2 run <pacote> <nó>`)
                pure_pursuit_process = subprocess.Popen(['ros2', 'run', 'meu_pacote', 'pure_pursuit'], 
                                                        stdout=subprocess.PIPE, 
                                                        stderr=subprocess.PIPE)
                return JsonResponse({'status': 'started'})
            except Exception as e:
                return JsonResponse({'status': 'error', 'message': str(e)})
        else:
            return JsonResponse({'status': 'already_running'})
    return JsonResponse({'status': 'invalid_request'}, status=400)

# Função para parar o nó
@csrf_exempt
def stop_node(request):
    global pure_pursuit_process
    if request.method == 'POST':
        if pure_pursuit_process is not None:
            try:
                # Enviar um sinal para matar o processo do nó ROS2
                os.kill(pure_pursuit_process.pid, signal.SIGINT)
                pure_pursuit_process = None
                return JsonResponse({'status': 'stopped'})
            except Exception as e:
                return JsonResponse({'status': 'error', 'message': str(e)})
        else:
            return JsonResponse({'status': 'not_running'})
    return JsonResponse({'status': 'invalid_request'}, status=400)

@csrf_exempt
def log_metric(request):
    if request.method == "POST":
        data = json.loads(request.body)
        WebMetric.objects.create(
            metric=data.get('metric'),
            value=data.get('value', 0.0),
            timestamp=data.get('timestamp')
        )
        return JsonResponse({"status": "ok"})
    return JsonResponse({"status": "invalid"}, status=400)