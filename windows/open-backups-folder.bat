@echo off
REM Opens the folder with the automatic daily backups.
if not exist "%~dp0..\data\backups" mkdir "%~dp0..\data\backups"
start "" explorer "%~dp0..\data\backups"
