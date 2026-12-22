# The page passes its terminal size on the kernel command line.
if [ "$(tty)" = /dev/ttyS0 ]; then
    for arg in $(cat /proc/cmdline); do
        case $arg in
            osb.cols=*) stty cols "${arg#*=}" ;;
            osb.rows=*) stty rows "${arg#*=}" ;;
        esac
    done
fi
