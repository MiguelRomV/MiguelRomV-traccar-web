# Equipos GPS soportados por VigilaTeh

Inventario de producción consultado el 2026-10-14 (America/Mexico_City). JAR instalado: Traccar **6.15.3**, `/opt/traccar/tracker-server.jar`. Se localizaron **271 clases ProtocolDecoder** y **266 protocolos con puerto por defecto** en PortConfigSuffix. Cuatro decodificadores son variantes de otros protocolos; Orbcomm no tiene puerto TCP/UDP propio en ese mapa.

## Uso y límites

Servidor para configurar un GPS físico: **vigilateh.duckdns.org**. Usar el puerto del protocolo exacto, la SIM/APN correctas y el IMEI registrado en Ajustes → Dispositivos. Un nombre comercial no identifica por sí solo el protocolo: existen clones. La plataforma retiró el rastreo nativo de celulares en APK 1.0.3; el soporte del formato OsmAnd en Traccar continúa disponible para clientes externos autorizados.

El catálogo lista todas las clases de decodificación instaladas, incluso variantes sin listener independiente. Marcas/modelos son ejemplos de la ficha oficial; no garantizan todos los firmwares. Las capacidades son evidencia estática de constantes de las clases Protocol/ProtocolDecoder del JAR, no una prueba de cada equipo. Una constante ausente no prueba que la función no exista: puede heredarse o depender del firmware/cableado. Las geocercas, historial y alertas calculadas del servidor funcionan sobre posiciones válidas; un relé de motor exige equipo, instalación y comando compatibles.

## Producción: protocolos, escucha y firewall

No hay overrides explícitos de *.port/*.ssl ni lista protocols.enable en traccar.xml. Los puertos por defecto se obtuvieron del bytecode **PortConfigSuffix del JAR instalado**, no de una versión master distinta. La columna de escucha se contrastó con `ss -H -lntup` y el MainPID del servicio Traccar. Se indican los transportes TCP/UDP realmente abiertos por ese proceso; escucha no implica apertura en Oracle.

Firewall del host, firewall-cmd --list-ports: `5009/tcp 5013/tcp 5023/tcp 5055/tcp 5222/tcp 51820/udp`. Los puertos 5009, 5013, 5023, 5055 y 5222 TCP son las aperturas GPS observadas; 51820/UDP corresponde a otra función y no se presenta como protocolo GPS. No se abrió ni modificó ningún puerto.

### Comprobación TCP externa desde Windows

Solo conexión y cierre, sin payload de protocolo ni comandos GPS. Resultado del 2026-10-14:

| Puerto TCP | Resultado observado |
| --- | --- |
| 5009 | TCP conectado; no se envió payload |
| 5013 | Sin conexión TCP desde este equipo (timeout/rechazo) |
| 5023 | TCP conectado; no se envió payload |
| 5055 | Sin conexión TCP desde este equipo (timeout/rechazo) |
| 5222 | Sin conexión TCP desde este equipo (timeout/rechazo) |

Esto confirma alcance desde este equipo para 5009/5023, no todos los CIDR de Oracle. 5013/5055/5222 permitidos por el host no resultaron alcanzables desde aquí; no se atribuye la causa a OCI sin leer Security Lists/NSG. No se modificaron reglas para resolverlo.

**Oracle Cloud (Security Lists/NSG): pendiente de corroboración.** No hay CLI OCI configurada accesible desde el servidor. La escucha y el firewall local no demuestran accesibilidad cloud. Acción: OCI Console → Networking → VCN → Subnet → Security Lists y Network Security Groups; comparar reglas de ingreso TCP 5009/5013/5023/5055/5222 y revisar sus CIDR. No abrir otros protocolos hasta decidir cuáles se usarán.

## Familias recomendadas y puertos comprobados

| Familia/modelos | Protocolo | Puerto por defecto | Consideración |
| --- | --- | --- | --- |
| Jimi IoT / Concox, GT06 y VL110C compatible | gt06 | 5023 | Confirmar firmware, protocolo y cableado del relé. |
| Teltonika FMB/FMC compatibles | teltonika | 5027 | Configurator; codecs e IO dependen del modelo. Apertura host no observada. |
| Coban TK103-2B / GPS-103 y compatibles | gps103 | 5001 | El nombre TK103 también aparece en variantes; identificar el equipo. 5013 es H02, no un puerto universal Coban. |
| Otros TK103 compatibles con tk103 | tk103 | 5002 | No confundir con gps103. |
| Queclink GV300/GV500 compatibles | gl200 | 5004 | 5026 no es el puerto GL200 de esta instalación. |
| Ruptela | ruptela | 5046 | 5028 corresponde a otro protocolo, no al Ruptela instalado. |
| Meitrack | meitrack | 5020 | Revisar modelo, comandos y sensores. |
| OsmAnd / formato Traccar Client | osmand | 5055 | HTTP del protocolo; APK VigilaTeh ya no registra/rastrea celulares. |

## HTTPS y SSL

La web/API se usan en https://vigilateh.duckdns.org (443). Los protocolos binarios GPS usan sus propios sockets TCP/UDP y no se convierten en HTTPS por compartir el dominio. Traccar ofrece configuración por protocolo de SSL donde corresponde, pero exige un dispositivo compatible y certificados/configuración de listener. En este inventario no hay overrides protocol.ssl. OsmAnd utiliza HTTP en 5055; un endpoint HTTPS para ese protocolo requiere un proxy TLS dedicado que no se presume existente. No cambiar una URL de GPS a https:// sin confirmar su transporte y puerto.

## Ejemplos de configuración (no ejecutados)

1. Registrar IMEI exacto y empresa/cliente en la plataforma.
2. Configurar APN, servidor y puerto conforme al manual del **modelo y firmware**.
3. Esperar primera posición y validar ignición. Probar comandos de motor solo con el operador y el vehículo en condiciones seguras.

GT06 compatible con sintaxis SERVER del fabricante:

```text
SERVER,1,vigilateh.duckdns.org,5023,0#
```

Es un ejemplo de familia, no un comando universal para todo dispositivo llamado GT06/VL110C. Confirmar los argumentos 1/0 y sintaxis en el manual específico; no se enviaron SMS ni se reconfiguraron equipos en esta auditoría.

Teltonika FMB920, con credenciales SMS vacías (dos espacios iniciales):

```text
  setparam 2001:APN;2002:;2003:;2004:vigilateh.duckdns.org;2005:5027;2006:0
```

2004 es dominio, 2005 puerto y 2006 transporte (0 TCP, 1 UDP). Si el equipo usa login/contraseña SMS, sustituir los dos espacios por esos campos. Teltonika Configurator es la alternativa. La apertura 5027 en host/cloud debe verificarse antes de usar este ejemplo.

## Catálogo completo instalado

| Protocolo / decodificador | Marca(s) o modelos representativos | Puerto por defecto | Observación de producción | Evidencia de funciones |
| --- | --- | --- | --- | --- |
| adm | Neomatica ADM100; Neomatica ADM101; Neomatica ADM300 | 5092 | Traccar: TCP | comando personalizado |
| ais | AIVDM/AIVDO AIS | 5130 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| alematics | Alematics AE1; Alematics AE1-W; Alematics AM1-S | 5140 | Traccar: TCP | odómetro |
| anytrek | Anytrek VT1611; Anytrek VT1508; Anytrek VT2208 | 5177 | Traccar: TCP | ignición, odómetro |
| apel | Apel T-104; Apel T-104PRO; Apel T-104 GLONASS | 5041 | Traccar: TCP | odómetro |
| aplicom | Aplicom A9; Aplicom A11; Aplicom A1 Max | 5049 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| appello | Appello 4P | 5109 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| aquila | iTriangle S101+; iTriangle S101; iTriangle U101V1+ | 5089 | Traccar: TCP | ignición, combustible, odómetro |
| ardi01 | Ardi 01 | 5075 | Traccar: TCP | batería |
| arknav | RX-9; RX-8W; RV-8 | 5107 | Traccar: TCP, UDP | Sin señal directa en constantes; revisar herencia/firmware |
| arknavx8 | Arknav CT-X8; Arknav GX; Arknav RX | 5119 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| armoli | Armoli S300; Armoli L300; Armoli L300wi | 5238 | Traccar: TCP | conductor, odómetro |
| arnavi | ARNAVI | 5100 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| arnavibinary | ARNAVI | 5100 (comparte arnavi) | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| arnavitext | ARNAVI | 5100 (comparte arnavi) | Traccar: TCP | ignición |
| astra | Astra AT-200; Astra AT-210; Astra AT-240 | 5103 | Traccar: TCP, UDP | Sin señal directa en constantes; revisar herencia/firmware |
| at2000 | Teltonika AT2000 | 5128 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| atrack | ATrack AT1; ATrack AT1Pro; ATrack AT5i | 5044 | Traccar: TCP, UDP | comando personalizado |
| auro | AURO Comfort 1060 | 5096 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| austinnb | Austin NB | 5158 | Traccar: UDP | Sin señal directa en constantes; revisar herencia/firmware |
| autofon | AutoFon D; AutoFon SE; AutoFon SE+ | 5077 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| autograde | AutoGrade | 5120 | Traccar: TCP | ignición |
| autotrack | AutoTrack XL; AutoTrack еLite | 5172 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| avema | Avema AT35; Avema AT35 3G; Avema AT35 LTE | 5171 | Traccar: TCP | conductor, odómetro |
| avl301 | Totem TZ-AVL301 | 5085 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| b2316 | Mictrack B2316 | 5230 | Traccar: UDP | batería |
| bce | BCE FM Light; BCE FM Light+; BCE FM Blue | 5080 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| blackkite | BlackKite Fleet; BlackKite BK-FLT-P1 | 5091 | Traccar: TCP | ignición |
| blue | ExtremTrac ET-700; ExtremTrac ET-700C; ExtremTrac ET-800 | 5206 | Traccar: TCP | ignición |
| box | BOXoptions+; BOXtracker; BOXsolo | 5065 | Traccar: TCP | ignición |
| bstpl | BSTPL-17IS; BSTPL-17A; BSTPL-17 | 5241 | Traccar: TCP | ignición, combustible, odómetro |
| bws | BWS NB2 | 5260 | Traccar: UDP | corte motor, restablecer motor, odómetro |
| c2stek | C2STEK; C2STEK MT-20; C2STEK TS10 | 5181 | Traccar: TCP | ignición |
| calamp | CalAmp ATU-620; CalAmp LMU-1100 Series; CalAmp TTU-700 Series | 5082 | Traccar: UDP | Sin señal directa en constantes; revisar herencia/firmware |
| carcell | Carcell CR1000; Carcell CR2000; Carcell CR3000 | 5114 | Traccar: TCP | ignición, corte motor, restablecer motor |
| carscop | Carscop CCTR-620; Carscop CCTR-622; Carscop CCTR-700 | 5040 | Traccar: TCP | odómetro |
| cartrack | CartrackGPS iTrackPro | 5061 | Traccar: TCP | odómetro |
| castel | Castel IDD-213G; Castel IDD-212GL; Castel IDD-212B | 5086 | Traccar: TCP, UDP | corte motor, restablecer motor |
| cautela | Cautela; Motorola HF | 5160 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| cellocator | Cellocator CelloTrack 6M (IP65); Cellocator CelloTrack IP67; Cellocator CelloTrack XT | 5033 | Traccar: TCP, UDP | Sin señal directa en constantes; revisar herencia/firmware |
| cguard | cGuard Personal; cGuard Atom; cGuard OBD | 5123 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| cityeasy | Cityeasy 520; Cityeasy 009; Cityeasy 006 | 5088 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| continental | Continental Vehicle Tracker | 5161 | Traccar: TCP | ignición, odómetro |
| cradlepoint | CradlePoint | 5118 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| dingtek | Dingtek DF550; Dingtek DF702; Dingtek DA130 | 5208 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| disha | Disha 9310; Disha 9320; Disha 9330 | 5097 | Traccar: TCP | batería, odómetro |
| dmt | Digital Matter G100; Digital Matter G60; Digital Matter G52S | 5137 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| dmthttp | REMORA | 5139 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| dolphin | Dolphin DO107 | 5219 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| dragino | Dragino TrackerD-LS; Dragino TrackerD; Dragino LBT1 | 5253 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| dsf22 | Digital Systems DSF10; Digital Systems DSF21; Digital Systems DSF22 | 5236 | Traccar: TCP, UDP | ignición, combustible |
| dualcam | Teltonika DualCam | 5232 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| dway | D-WAY | 5150 | Traccar: TCP | conductor |
| easytrack | ET-01; ET-06; ATRAX-S1 | 5056 | Traccar: TCP | corte motor, restablecer motor, comando personalizado |
| eelink | Eelink TK115; Eelink TK116; Eelink GOT08 | 5064 | Traccar: TCP, UDP | corte motor, restablecer motor, comando personalizado |
| egts | EGTS (Era-Glonass) | 5162 | Traccar: TCP | odómetro |
| enfora | Enfora Mini MT; Enfora GSM2338; Enfora GSM2448 | 5008 | Traccar: TCP, UDP | corte motor, restablecer motor, comando personalizado |
| ennfu | Ennfu Ebike Tracker; Ennfu EFS-LTE1800 | 5220 | Traccar: TCP | batería |
| envotech | Envotech T63; RadioSecure SLM; RadioSecure SLM-m | 5240 | Traccar: TCP | combustible |
| eseal | eSeal | 5169 | Traccar: TCP | comando personalizado |
| esky | eSky ES610; Mictrack MT821 | 5147 | Traccar: TCP, UDP | ignición, odómetro |
| extremtrac | ExtremTrac ET800E; ExtremTrac MC500; ExtremTrac ET9000 | 5126 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| fifotrack | Fifotrack A100; Fifotrack A200; Fifotrack A300 | 5124 | Traccar: TCP | comando personalizado |
| fleetguide | FleetGuide; FleetGuide 4; FleetGuide 6 | 5254 | Traccar: UDP | ignición |
| flespi | Flespi | 5149 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| flexapi | InHand VT310; InHand VT320 | 5235 | Traccar: TCP | ignición |
| flexcomm | Flexcomm Series; FT-3150 | 5142 | Traccar: TCP | combustible, batería |
| flexiblereport | Global Position GP-900M | 5227 | Traccar: UDP | ignición, odómetro |
| flextrack | Lommy Pro; Lommy Personal; Lommy Eye | 5090 | Traccar: TCP | odómetro |
| fox | Fox Easy AVL; Fox Lite AVL; Fox Advanced AVL | 5105 | Traccar: TCP | combustible, odómetro |
| freedom | Freedom PT-9; Freedom PT-10 | 5066 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| freematics | Freematics Traccar Edition    
        RECOMMENDED; Freematics ONE+ Model A; Freematics ONE+ Model B | 5170 | Sí, puerto en escucha | Sin señal directa en constantes; revisar herencia/firmware |
| futureway | Futureway; Smart Crutches; Futureway FP03 | 5213 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| g1rus | GoSafe G1RUS | 5244 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| galileo | GalileoSky 2.5; GalileoSky 4.0; GalileoSky 5.0 | 5034 | Traccar: TCP | comando personalizado |
| gator | Gator M528; Gator M508; Gator M518 | 5052 | Traccar: TCP, UDP | corte motor, restablecer motor, odómetro |
| genx | GenX GNX-20; GenX GNX-6; GenX GNX-5P | 5148 | Traccar: TCP | ignición, odómetro |
| gl100 | Queclink | 5003 | Traccar: TCP, UDP | Sin señal directa en constantes; revisar herencia/firmware |
| gl200 | Queclink | 5004 | Traccar: TCP, UDP | corte motor, restablecer motor |
| gl200binary | Queclink | 5004 (comparte gl200) | Traccar: TCP, UDP | corte motor, restablecer motor |
| gl200text | Queclink | 5004 (comparte gl200) | Traccar: TCP, UDP | corte motor, restablecer motor |
| gl601 | GL601; GL601CEU | 5257 | Traccar: TCP | batería |
| globalsat | GlobalSat TR-151; GlobalSat TR-151SP; GlobalSat TR-203 | 5043 | Traccar: TCP | comando personalizado |
| globalstar | Globalstar | 5185 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| gnx | GNX-2; GNX-3 | 5106 | Traccar: TCP | conductor |
| gosafe | GoSafe G1S; GoSafe G2P; GoSafe G3A | 5078 | Traccar: TCP, UDP | Sin señal directa en constantes; revisar herencia/firmware |
| gotop | Gotop Omega T600; Gotop TL007; Gotop TL201 | 5050 | Traccar: TCP | batería |
| gps056 | GPS056 | 5141 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| gps103 | Coban y variantes | 5001 | Traccar: TCP, UDP | corte motor, restablecer motor, comando personalizado |
| gpsgate | GpsGate | 5026 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| gpsmarker | GPS Marker M130; GPS Marker M80; GPS Marker M70 | 5057 | Traccar: TCP | batería |
| gpsmta | GPSMTA | 5038 | Traccar: UDP | batería |
| granit | Granit Navigator 4; Granit Navigator 5 | 5113 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| gs100 | Galeb GS100; Galeb GS-200; Galeb GPS Locator | 5223 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| gt02 | Concox GT02; Concox TR02; Concox GT02A | 5022 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| gt06 | Jimi IoT / Concox / Jimilab | 5023 | Traccar: TCP | ignición, corte motor, restablecer motor, comando personalizado, combustible, batería, conductor, odómetro |
| gt30 | GT-30 | 5131 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| h02 | H02 y clones compatibles | 5013 | Traccar: TCP, UDP | corte motor, restablecer motor |
| haicom | Haicom HI-602X; Haicom HI-603X; Haicom HI-604X | 5063 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| homtecs | Homtecs H20 | 5104 | Traccar: UDP | Sin señal directa en constantes; revisar herencia/firmware |
| hoopo | Hoopo Platform API | 5231 | Traccar: TCP | batería |
| huasheng | HuaSheng HS-500P; HuaSheng HS-300V; HuaSheng HS-400 | 5111 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| hunterpro | HunterPro CP60G | 5116 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| hyn600 | HYN600; AVT20; AVT50 | 5258 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| idpl | IDPL | 5110 | Traccar: TCP | ignición |
| intellitrac | IntelliTrac P1; IntelliTrac X1 Plus; IntelliTrac X8 | 5037 | Traccar: TCP | combustible |
| iotm | Xirgo FMS500; Xirgo XG3700; Xirgo XG3780 | 5218 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| its | ITS; AIS140 | 5179 | Traccar: TCP | ignición, corte motor, restablecer motor, odómetro |
| ivt401 | Intellinet IVT 401; TL500; TL1000 | 5153 | Traccar: TCP | conductor, odómetro |
| jido | Jido T63 | 5237 | Traccar: TCP | batería, odómetro |
| jimiphoto | Jimi IoT Photo/Video Upload | 5267 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| jmak | JMAK JR11; JMAK JR12 | 5259 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| jpkorjar | JP-KORJAR | 5122 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| jt1078 | JT1078 | 5263 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| jt600 | Jointech JT600; Jointech GP4000; Jointech GP5000 | 5014 | Traccar: TCP | corte motor, restablecer motor |
| jt808 | JT808; Huabao HB-A5; Gosafe G1C | 5015 | Traccar: TCP | corte motor, restablecer motor, comando personalizado, batería |
| kenji | Kenji KJ-8501 | 5102 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| khd | KHD KG100; KHD KG200; KHD KG300 | 5058 | Traccar: TCP | ignición, corte motor, restablecer motor, combustible, batería, conductor, odómetro |
| l100 | Atlanta Systems Atlanta C-100; Atlanta Systems Atlanta G-100; Atlanta Systems Atlanta L-100 | 5112 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| laipac | Laipac StarFinder AIRE; Laipac StarFinder Lite; Laipac StarFinder Bus | 5048 | Traccar: TCP | comando personalizado, odómetro |
| leafspy | Leaf Spy Pro | 5193 | Traccar: TCP | batería, conductor |
| m2c | M2C2020 | 5157 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| m2m | M2M-Mini | 5054 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| maestro | Maestro MT-01 | 5129 | Traccar: TCP | ignición, odómetro |
| manpower | MP2030A; MP2030B; MP2031A | 5042 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| mavlink2 | MAVLink compatible drones | 5224 | Traccar: UDP | Sin señal directa en constantes; revisar herencia/firmware |
| maxpb | MaxPB; Maxtrack MXT-130; Maxtrack MXT-140 | 5221 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| megastek | Megastek MT-90; Megastek MT-100; Megastek GPT-69 | 5024 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| meiligao | Meiligao | 5009 | Traccar: TCP, UDP | corte motor, restablecer motor, conductor |
| meitrack | Meitrack | 5020 | Traccar: TCP, UDP | corte motor, restablecer motor, comando personalizado |
| mictrack | Mictrack MT550; Mictrack MT825; Mictrack ES821 | 5191 | Traccar: TCP, UDP | Sin señal directa en constantes; revisar herencia/firmware |
| milesmate | GPS Box GB101; MM101A | 5176 | Traccar: TCP | ignición |
| minifinder | MiniFinder Pico; MiniFinder Atto; EV-07 | 5062 | Traccar: TCP | batería |
| minifinder2 | MiniFinder Nano; MiniFinder Atto Pro; MiniFinder Rex | 5187 | Traccar: TCP | batería, odómetro |
| mobilogix | Mobilogix MT2000; Mobilogix MT2000S; Mobilogix MT4x00 | 5216 | Traccar: TCP | ignición, corte motor, restablecer motor, comando personalizado |
| moovbox | Icomera MoovBox; Icomera MoovBox M320; Icomera MoovBox M220 | 5212 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| motor | Motor | 5202 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| mta6 | Gruz; Personal; ZoomBox | 5028 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| mtx | MTX-Tunnel GPS | 5083 | Traccar: TCP | odómetro |
| mxt | Maxtrack MXT-142; Maxtrack MTC-700; Maxtrack MTC-780 | 5087 | Traccar: TCP | ignición, conductor, odómetro |
| navigil | Navigil TD230; Navigil uTrace03e | 5025 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| navis | Signal S-2115; Signal S-2117; Navis CH-4713 | 5019 | Traccar: TCP | comando personalizado |
| naviset | Naviset GT-20 | 5194 | Traccar: TCP | combustible, odómetro |
| ndtpv6 | Santel Granit-Navigator; Santel Granit-Navigator 4; Santel Granit-Navigator 4.10 | 5243 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| neos | AVLSAT GEO5; AVLSAT NEO5; AVLSAT NEO7 | 5183 | Traccar: UDP | batería |
| net | NET | 5215 | Traccar: TCP | odómetro |
| niot | NIOT | 5210 | Traccar: TCP | ignición, odómetro |
| noran | Noran NR002; Noran NR006; Noran NR008 | 5053 | Traccar: UDP | corte motor, restablecer motor, combustible, odómetro |
| nto | NTO tracker | 5250 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| nvs | Navis СН-5707; NVS-RTK-M | 5101 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| nyitech | Nyitech NT-183W; Nyitech NT-183G | 5182 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| obddongle | OBD Dongle | 5115 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| oigo | Oigo AR-2GM; Oigo AR-3HU; Oigo AR-2CX | 5121 | Traccar: UDP | Sin señal directa en constantes; revisar herencia/firmware |
| oko | OKO-S2; OKO-E; OKO-NAVI | 5152 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| omnicomm | Omnicomm Profi; Omnicomm Optim; Omnicomm Light | 5203 | Traccar: TCP | ignición, batería |
| opengts | OpenGTS; GPSLogger | 5159 | Traccar: TCP | batería |
| orbcomm | Fabricante/modelo por identificar; revisar ficha de protocolo | — | Integración/variante sin puerto propio | Sin señal directa en constantes; revisar herencia/firmware |
| orion | Orion ET-100; Orion OBDtrac; Orion BD-2012 | 5070 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| osmand | OsmAnd / formato Traccar Client | 5055 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| outsafe | Sigaba OutSafe | 5200 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| owntracks | OwnTracks | 5144 | Traccar: TCP | ignición, batería, odómetro |
| pacifictrack | Pacific Track PT40; Pacific Track PT10 | 5198 | Traccar: UDP | combustible, odómetro |
| pathaway | PathAway | 5099 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| piligrim | Piligrim PL250; Piligrim 6000N; Piligrim Patrol | 5059 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| plugin | Plugin | 5192 | Traccar: TCP | ignición, combustible, odómetro |
| polte | POLTE | 5214 | Traccar: TCP | batería |
| portman | Portman; Portman GT3105MG-PT; Portman NT1000 | 5211 | Traccar: TCP | corte motor, restablecer motor |
| positrex | VT 110 210; VT 110 211; VT 110 010 | 5252 | Traccar: UDP | odómetro |
| pretrace | Pretrace TC85D; Pretrace TC56; Pretrace TC55 | 5133 | Traccar: TCP | comando personalizado, batería, conductor, odómetro |
| pricol | Pricol | 5134 | Traccar: TCP, UDP | odómetro |
| progress | Progress 7s | 5012 | Traccar: TCP | odómetro |
| pst | PST | 5207 | Traccar: TCP, UDP | ignición, corte motor, restablecer motor, batería |
| pt215 | ThinkRace PT215 | 5197 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| pt3000 | PT3000 | 5045 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| pt502 | Bofan PT03; Bofan PT30; Bofan PT80 | 5017 | Traccar: TCP | comando personalizado |
| pt60 | iStartek PT60 | 5164 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| pui | Positioning Universal; Positioning Universal FJ1000 series; Positioning Universal FJ1500LA | 5249 | Traccar: TCP | ignición |
| r12w | MyRope R12W | 5226 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| r16h | MyRope R16H | 5266 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| racedynamics | Race Dynamics | 5195 | Traccar: TCP | ignición, conductor |
| radar | Radar Duo; Radar Trio | 5188 | Traccar: TCP | ignición, odómetro |
| radshid | Radshid X0 | 5265 | Traccar: TCP | ignición, batería, conductor, odómetro |
| ramac | RAMAC | 5251 | Traccar: TCP | batería |
| raveon | Raveon RV-M7 | 5117 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| recoda | Recoda M610 | 5151 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| retranslator | Wialon Retranslator | 5167 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| rftrack | RFTRACK | 5245 | Traccar: TCP | batería |
| riti | Riti SLS-00886; Riti SLS-012SF; Tongya TYN_886 | 5071 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| robotrack | SAY Technology ROBOT-UPS; SAY Technology ROBOT-GPS; SAY Technology ROBOTRACK | 5163 | Traccar: TCP | batería |
| rst | RST MINI LOW COST; RST MINI; RST LOW COST | 5196 | Traccar: UDP | ignición, conductor, odómetro |
| ruptela | Ruptela | 5046 | Traccar: TCP | corte motor, restablecer motor, comando personalizado |
| s168 | Rayoid S168 | 5204 | Traccar: TCP | batería |
| sabertek | Sabertek Micro Genie | 5166 | Traccar: TCP | ignición, batería, odómetro |
| sanav | Sanav GC-101; Sanav CT-24; Sanav CT-58 | 5051 | Traccar: TCP, UDP | ignición |
| sanul | SANUL | 5186 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| satsol | SAT-LITE 4; SAT-LITE 3 | 5184 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| sigfox | Oyster Sigfox | 5154 | Traccar: TCP | batería |
| siwi | SIWI | 5135 | Traccar: TCP | ignición, odómetro |
| skypatrol | Skypatrol TT8750; Skypatrol TT8750+; Skypatrol TT9500 | 5021 | Traccar: UDP | odómetro |
| smartcar | Smartcar | 5262 | Traccar: TCP | batería, odómetro |
| smartsole | GPS SmartSole | 5178 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| smokey | Smokey | 5125 | Traccar: UDP | Sin señal directa en constantes; revisar herencia/firmware |
| snapper | Snapper GN8 | 5256 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| solarpowered | Solar Powered | 5201 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| spot | SPOT; SPOT GEN3 | 5156 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| starcom | Starcom Helios; Starcom Helios TT; Starcom Helios Advanced | 5190 | Traccar: UDP | ignición, combustible, odómetro |
| starlink | StarLink Asset; StarLink Trailer; Starlink TrackerBT | 5136 | Traccar: TCP | ignición, combustible, batería, conductor, odómetro |
| startek | iStartek; iStartek VT100; iStartek VT100-L | 5222 | Traccar: TCP | corte motor, restablecer motor, comando personalizado |
| stb | STB IND 01; STB IND 02 | 5229 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| stl060 | Silicon Techlabs STL060 | 5060 | Traccar: TCP | ignición, combustible, conductor, odómetro |
| suntech | Suntech | 5011 | Traccar: TCP | corte motor, restablecer motor |
| supermate | Supermate D-series; Supermate D11; Supermate D11-G | 5108 | Traccar: TCP | odómetro |
| svias | SVias Vias700; SVias REP-373 | 5168 | Traccar: TCP | ignición, corte motor, restablecer motor, comando personalizado, batería, odómetro |
| swiftech | SWIFTECH | 5217 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| t55 | Gelix; Gelix-2; GoPass GPS-911(M) | 5005 | Traccar: TCP, UDP | Sin señal directa en constantes; revisar herencia/firmware |
| t57 | T57 | 5155 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| t622iridium | Meitrack T622G-F9; CR-GPS ST4000; CR-GPS CR4000 | 5248 | Traccar: TCP | odómetro |
| t800x | Topflytech T8808; Topflytech T8803 PRO; Topflytech T8806 | 5094 | Traccar: TCP, UDP | comando personalizado |
| taip | Syrus GPS; E-Track; Lantrix | 5031 | Traccar: TCP, UDP | ignición, conductor, odómetro |
| techtlt | GPSRX12; GPSRX14; GPSRX16 | 5189 | Traccar: UDP | Sin señal directa en constantes; revisar herencia/firmware |
| techtocruz | Techto Cruz | 5234 | Traccar: TCP | ignición, odómetro |
| tek | TEK-586; TEK-733 | 5173 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| telemax | Telemax | 5165 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| telic | Telic SBC-AVL; Telic SBC3; SBC3 | 5067 | Traccar: TCP | ignición |
| teltonika | Teltonika | 5027 | Traccar: TCP, UDP | corte motor, restablecer motor, comando personalizado |
| teratrack | SKY IoT | 5239 | Traccar: TCP | batería, conductor, odómetro |
| thinkpower | ThinkPower TL904C; ThinkPower TL904B; ThinkPower TL904A | 5228 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| thinkrace | ThinkRace VT100; ThinkRace VT06 | 5098 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| thuraya | Thuraya T2M-Dual; Thuraya T2M-SAT; Thuraya T2M | 5242 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| tk102 | Fabricante/modelo por identificar; revisar ficha de protocolo | 5036 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| tk103 | Variantes TK103 (identificar protocolo) | 5002 | Traccar: TCP, UDP | ignición, corte motor, restablecer motor, comando personalizado, combustible, odómetro |
| tlt2h | TLT-2F; V520; Mictrack TLT-2H | 5030 | Traccar: TCP, UDP | Sin señal directa en constantes; revisar herencia/firmware |
| tlv | TLV | 5146 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| tmg | Migadgets TrackMiGaddi; Migadgets TMG188 | 5132 | Traccar: TCP | ignición, conductor, odómetro |
| topflytech | TopFlyTech | 5047 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| topin | ZhongXun Topin; Topin ZX303; Topin ZX810 | 5199 | Traccar: TCP | batería |
| totem | Totem TZ-AVL02; Totem TZ-AVL03; Totem TZ-AVL05 | 5007 | Traccar: TCP | corte motor, restablecer motor, comando personalizado |
| tr20 | TrackPro TR20; TrackPro TR60 | 5018 | Traccar: TCP, UDP | Sin señal directa en constantes; revisar herencia/firmware |
| tr900 | GlobalSat TR-900; NEO1; NEO2 | 5074 | Traccar: TCP, UDP | Sin señal directa en constantes; revisar herencia/firmware |
| trackbox | Parallel Trackbox | 5068 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| trakmate | TrakMate | 5127 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| tramigo | Tramigo T23; Tramigo T22; Tramigo T24 | 5073 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| transync | TranSync AIS 140 | 5247 | Traccar: TCP | ignición, conductor, odómetro |
| trv | ZGPAX PG88; ZGPAX S88; ZGPAX PG22 | 5010 | Traccar: TCP | batería |
| tt8850 | Skypatrol TT8850 | 5079 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| ttnhttp | The Things Network (TTN) | 5261 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| tytan | Tytan SAT DS520; Tytan SAT DS530; Tytan SAT DS540 | 5084 | Traccar: UDP | ignición |
| tzone | Totem TZ-AVL19 | 5029 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| ulbotech | Ulbotech T370; Ulbotech T360; Ulbotech T303 | 5072 | Traccar: TCP | comando personalizado |
| upro | U-Pro mini; Kingwo MT01; Kingwo MT02S | 5095 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| uux | UUx device | 5225 | Traccar: TCP | odómetro |
| v680 | Gotop V680; P10; HC207 | 5016 | Traccar: TCP, UDP | Sin señal directa en constantes; revisar herencia/firmware |
| valtrack | VALTRACK-V4 | 5255 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| visiontek | Visiontek 84 VT; Visiontek 86 VT; Visiontek VT87 | 5069 | Traccar: TCP | ignición, conductor, odómetro |
| vlt | VLT | 5246 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| vnet | VNET; VNET TG102LE; VNET TG102E | 5205 | Traccar: TCP | odómetro |
| vt200 | ThinkRace VT200; ThinkRace VT400; Cantrack T80 OBD | 5143 | Traccar: TCP | ignición, odómetro |
| vtfms | VTFMS | 5145 | Traccar: TCP, UDP | combustible, odómetro |
| watch | JM09; A9 GPS tracker; T8S | 5093 | Traccar: TCP | comando personalizado, alarmas, batería |
| wialon | Wialon IPS; MasterKit; MasterKit BM8009 | 5039 | Traccar: TCP, UDP | Sin señal directa en constantes; revisar herencia/firmware |
| wli | Piccolo STX​​; Piccolo Plus; Piccolo Hybrid+​​​ | 5209 | Traccar: TCP | odómetro |
| wondex | WondeX VT300; WondeX SPT-10; Incutex TK5000 | 5032 | Traccar: TCP, UDP | odómetro |
| wristband | Wrist Band | 5174 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| xexun | Xexun | 5006 | Traccar: TCP | corte motor, restablecer motor |
| xexun2 | Xexun TT18 4G; Xexun X01; Xexun X02 | 5233 | Traccar: TCP | comando personalizado, batería |
| xexun3 | Xexun v03; Xexun X05; Xexun X02 | 5264 | Traccar: TCP | batería |
| xirgo | Xirgo XT-2000G; Xirgo XT-2060G; Xirgo XT-2050C | 5081 | Traccar: TCP, UDP | Sin señal directa en constantes; revisar herencia/firmware |
| xrb28 | XRB 28 | 5180 | Traccar: TCP | comando personalizado, batería |
| xt013 | Xexun XT013 | 5076 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |
| xt2400 | Xirgo XT2400 Series; Xirgo XT6300 Series | 5138 | Traccar: UDP | Sin señal directa en constantes; revisar herencia/firmware |
| ywt | V-MT001; V208 | 5035 | Traccar: TCP | Sin señal directa en constantes; revisar herencia/firmware |

## Fuentes y reproducibilidad

- [Documentación de protocolos Traccar](https://www.traccar.org/protocols/).
- [Catálogo oficial de dispositivos, protocolo y puerto](https://www.traccar.org/devices/); se consultó para ejemplos de modelos, no como lista versionada del servidor.
- [Código oficial de protocolos](https://github.com/traccar/traccar/tree/master/src/main/java/org/traccar/protocol); master puede diferir del JAR instalado.
- JAR instalado: manifest Implementation-Version, listado de clases y `javap -c -p org.traccar.config.PortConfigSuffix`; `javap -c` sobre Protocol/ProtocolDecoder para constantes de funciones. Inventario sanitizado en docs/gps-production-inventory-20261014.json.
- [Manual oficial Teltonika FMB920](https://wiki.teltonika-gps.com/images/1/19/Quick-manual-FMB920.pdf), configuración SMS.
- [Comandos oficiales Teltonika](https://wiki.teltonika-gps.com/view/FMB002_SMS/GPRS_Commands).
- [Manual de familia Jimi IoT VL501](https://www.jimilab.com/wp-content/uploads/2022/09/VL501.pdf). No sustituye el manual específico de VL110C.

Pendientes de validación de hardware: VL110C altitud depende del firmware; sensores/IO y relé se confirman por instalación. No se garantiza altitud real ni corte por marca sin probar el modelo. Security Lists/NSG de Oracle requieren comprobación del operador; no se accedió a su consola ni se cambiaron reglas.

SHA-256 del JAR inventariado: `d09e187f8610400c61ecf0fbeafcfa1cfc43574438d6f65c22de600da28aca3e`.
