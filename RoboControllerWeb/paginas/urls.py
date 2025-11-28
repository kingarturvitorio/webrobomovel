from django.urls import path
from .views import IndexView, SobreView, AtuadoresSensoresView, GraficosView, ManualView, PlantioView, ROSView, ROSView2, mapa, enviar_rota, iniciar_rota, waypoints, generate_path, start_node, stop_node, log_metric

urlpatterns = [
    path('', IndexView.as_view(), name='index'),
    path('sobre/', SobreView.as_view(), name='sobre'),
    path('atuadoressensores/', AtuadoresSensoresView.as_view(), name='atuadoressensores'),
    path('graficos/', GraficosView.as_view(), name='graficos'),
    path('manual/', ManualView.as_view(), name='manual'),
    path('plantio/', PlantioView.as_view(), name='plantio'),
    path('ros/', ROSView.as_view(), name='ros'),
    path('ros2/', ROSView2.as_view(), name='ros2'),
    path('mapa/', mapa, name='mapa'),
    path('enviar-rota/', enviar_rota, name='enviar_rota'),
    path('iniciar-rota/', iniciar_rota, name='iniciar_rota'),
    path('waypoints/', waypoints, name='waypoints'),
    path('generate-path/', generate_path, name='generate_path'),
    path('start_node/', start_node, name='start_node'),
    path('stop_node/', stop_node, name='stop_node'),
    path('log_metric/', log_metric, name='log_metric'),
]