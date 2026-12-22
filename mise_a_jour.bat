@echo off
rem Met a jour les donnees du site : parties SoloQ / Flex, Note Vanilla, champion pools conseilles, notes DPM.
rem Double-clic pour lancer. Peut etre interrompu et relance : les parties deja recuperees sont gardees.
setlocal
chcp 65001 >nul
set PYTHONIOENCODING=utf-8
cd /d "%~dp0"
title Mise a jour des donnees du site

echo.
echo === 1/4 : parties SoloQ / Flex des joueurs ===
echo.
python ranked.py
if errorlevel 1 goto erreur

echo.
echo === 2/4 : Note Vanilla ===
echo.
echo Seules les nouvelles parties sont notees. Premier lancement : environ 2 h 30.
python notes_site.py
if errorlevel 1 goto erreur

echo.
echo === 3/4 : champion pools conseilles ===
echo.
python pool_advice.py
if errorlevel 1 goto erreur

echo.
echo === 4/4 : notes DPM ===
:dpm
echo.
echo Sur dpm.lol, clique sur le favori "Notes DPM" sur la page de chaque joueur voulu.
echo Quand c'est fait, reviens ici : O = enregistrer les notes, N = passer cette etape.
choice /c ON /m "Enregistrer les notes DPM"
if errorlevel 2 goto fin
echo.
python dpm_notes.py
rem pas de note dans le presse-papiers : on repose la question
if errorlevel 1 goto dpm

:fin

rem onglet Replays de la page joueur (replays enregistres par replays_client.py)
python replays_site.py

echo.
echo === Mise a jour terminee ===
echo.
pause
exit /b 0

:erreur
echo.
echo === ERREUR : mise a jour interrompue, voir le message ci-dessus ===
echo.
pause
exit /b 1
