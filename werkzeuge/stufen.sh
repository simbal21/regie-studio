# Shared by umgebungen.sh and modelle-laden.sh: read stages, dry run, check in advance. Only sourced.
VORGABE=ltx25 # which LTX "video" means, like VORGABE in src/pruefung/kosten.js
STUFEN=("$@")
[ $# -eq 0 ] && STUFEN=(alles)
for s in "${STUFEN[@]}"; do
  case "$s" in
    engine|video|video-wan|video-ltx23|video-ltx25|bewegung|alles) ;;
    *) echo "Stage unknown: $s (allowed: engine, video, video-wan, video-ltx23, video-ltx25, bewegung, alles)" >&2; exit 1 ;;
  esac
done
case " ${STUFEN[*]} " in *" alles "*) STUFEN=(engine video bewegung) ;; esac
for i in "${!STUFEN[@]}"; do if [ "${STUFEN[$i]}" = video ]; then STUFEN[$i]="video-$VORGABE"; fi; done
malt() { case " ${STUFEN[*]} " in *" video-"*) return 0 ;; *) return 1 ;; esac; }
will() { case " ${STUFEN[*]} " in *" $1 "*) return 0 ;; *) return 1 ;; esac; }
# TROCKEN=1 only shows what would run
tu() { if [ -n "${TROCKEN:-}" ]; then echo "+ $*"; else "$@"; fi; }
vorab() {
  [ -n "${REGIE_VORAB_OK:-}" ] && return 0
  command -v node >/dev/null || { echo "Node is missing. Next command: brew install node" >&2; exit 1; }
  node src/bereit.js vorab "${STUFEN[@]}" || [ -n "${TROCKEN:-}" ] || exit 1
  export REGIE_VORAB_OK=1
}
