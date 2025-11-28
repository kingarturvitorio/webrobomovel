from django.contrib import admin
from .models import WebMetric
# Register your models here.

@admin.register(WebMetric)
class WebMetricAdmin(admin.ModelAdmin):
    list_display = ('timestamp', 'metric', 'value')
    list_filter = ('metric',)