# The page never logs out, so write the history after every command.
# After osb-agent has replaced the home folder, load its history and settings.
# That is several times faster than a new login shell.
os_browser_home=
os_browser_replaced() {
    history -a
    local home=
    [ ! -e /run/os-browser-home ] || read -r home </run/os-browser-home
    [ "$home" != "$os_browser_home" ] || return 1
    os_browser_home=$home
    history -c
    history -r
    for os_browser_profile in ~/.bash_profile ~/.bash_login ~/.profile /dev/null; do
        [ ! -r "$os_browser_profile" ] || break
    done
}
if [ -n "$BASH_VERSION" ]; then
    # Not sourced in the function: "declare" would make local variables there.
    PROMPT_COMMAND='! os_browser_replaced || . "$os_browser_profile"'
fi
