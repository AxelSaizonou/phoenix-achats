"""Démarre un moteur ClamAV local et le worker, avec arrêt des processus associés."""
import os
from pathlib import Path
import signal
import socket
import subprocess
import sys
import time

import phoenix_traitement as pt

processus = []

def arreter(*_):
    for p in reversed(processus):
        if p.poll() is None:
            p.terminate()
    for p in processus:
        try: p.wait(timeout=10)
        except subprocess.TimeoutExpired:
            p.kill()
            p.wait()


def main():
    if not pt.clamav_azure_demo_autorise():
        raise RuntimeError('Le lanceur exige le mode ClamAV Azure démo explicite.')
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(0))
    signal.signal(signal.SIGINT, lambda *_: sys.exit(0))
    try:
        # Le worker ne démarre jamais avant le téléchargement des signatures.
        subprocess.run(['freshclam','--config-file=/app/freshclam.conf','--stdout'],check=True,timeout=900)
        processus.append(subprocess.Popen(['clamd','--config-file=/app/clamd.conf','--foreground']))
        fin=time.monotonic()+180
        while True:
            if processus[0].poll() is not None: raise RuntimeError('ClamAV arrêté au démarrage.')
            try:
                with socket.create_connection(('127.0.0.1',3310),timeout=2) as s:
                    s.sendall(b'zPING\0')
                    if s.recv(64).strip(b'\0\n') == b'PONG': break
            except OSError: pass
            if time.monotonic() >= fin: raise RuntimeError('ClamAV ne répond pas après 180 secondes.')
            time.sleep(2)
        # Contrôle du moteur réel : un texte sain et la chaîne standard EICAR.
        sain,_,version=pt.analyse_clamav(b'Phoenix : controle de demarrage sain.\n')
        infecte,_,_=pt.analyse_clamav(pt.EICAR)
        if not sain or infecte: raise RuntimeError('Autotest ClamAV sain/EICAR échoué.')
        print(f'ClamAV prêt : {version}. Autotest sain/EICAR réussi.',flush=True)
        if '--verifier' in sys.argv:
            return
        processus.append(subprocess.Popen(['freshclam','--config-file=/app/freshclam.conf','--daemon','--foreground','--checks=12','--stdout']))
        processus.append(subprocess.Popen([sys.executable,'-u',str(Path(__file__).with_name('phoenix_traitement.py'))]))
        while all(p.poll() is None for p in processus): time.sleep(2)
        raise RuntimeError('Un processus ClamAV, mise à jour ou traitement est arrêté ; arrêt du groupe.')
    finally: arreter()

if __name__ == '__main__':
    try: main()
    except Exception as exc:
        # Éviter de recopier des exceptions pouvant inclure une chaîne de connexion.
        print(f'Démarrage ClamAV/traitement interrompu ({type(exc).__name__}).',file=sys.stderr,flush=True)
        sys.exit(1)
